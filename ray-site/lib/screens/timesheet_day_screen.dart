import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/timesheet.dart';
import '../widgets/attendance_widgets.dart';
import '../widgets/ui.dart';
import 'timesheet_screen.dart';

typedef ProjectPick = ({TimesheetProject project, TimesheetTask? task});

/// Lets the user pick one of [tasks] or "no specific task". Null when dismissed.
Future<({TimesheetTask? task})?> chooseTask(BuildContext context, List<TimesheetTask> tasks, {TimesheetTask? current}) {
  final l10n = context.l10n;
  return showModalBottomSheet<({TimesheetTask? task})>(
    context: context,
    showDragHandle: true,
    isScrollControlled: true,
    builder: (context) {
      Widget option(String title, TimesheetTask? task) {
        final selected = task?.id == current?.id;
        return ListTile(
          selected: selected,
          leading: Icon(selected ? Icons.radio_button_checked : Icons.radio_button_unchecked),
          title: Text(title),
          onTap: () => Navigator.pop(context, (task: task)),
        );
      }

      return SafeArea(
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.75),
          child: ListView(
            shrinkWrap: true,
            children: [
              ListTile(title: Text(l10n.tsChooseTask, style: Theme.of(context).textTheme.titleMedium)),
              option(l10n.tsNoTask, null),
              for (final task in tasks) option(task.title, task),
              const SizedBox(height: 8),
            ],
          ),
        ),
      );
    },
  );
}

class _Draft {
  _Draft({this.project, this.task, required double hours, String label = '', String description = ''})
      : hours = TextEditingController(text: hoursInput(hours)),
        label = TextEditingController(text: label),
        description = TextEditingController(text: description);

  /// Null for work outside a project, which then needs a [label].
  final TimesheetProject? project;
  TimesheetTask? task;
  final TextEditingController hours;
  final TextEditingController label;
  final TextEditingController description;

  double? get parsedHours => parseHours(hours.text);

  bool get hoursValid {
    final h = parsedHours;
    return h != null && h > 0 && h <= maxDayHours;
  }

  bool get needsLabel => project == null && label.text.trim().isEmpty;

  bool get valid => hoursValid && !needsLabel;

  String get signature =>
      '${project?.id ?? ''}|${label.text.trim()}|${task?.id ?? ''}|${parsedHours ?? hours.text}|${description.text.trim()}';

  TimesheetEntry toEntry() => TimesheetEntry(
        project: project,
        label: label.text.trim(),
        task: project == null ? null : task,
        hours: parsedHours ?? 0,
        description: description.text.trim(),
      );

  void dispose() {
    hours.dispose();
    label.dispose();
    description.dispose();
  }
}

/// Edits one day's entries (a project with an optional task, or work named by a label; hours; note)
/// and saves them in one request.
class TimesheetDayScreen extends StatefulWidget {
  const TimesheetDayScreen({super.key, required this.day});

  final TimesheetDay day;

  @override
  State<TimesheetDayScreen> createState() => _TimesheetDayScreenState();
}

class _TimesheetDayScreenState extends State<TimesheetDayScreen> {
  late final AppScope _scope = AppScope.of(context);
  final List<_Draft> _drafts = [];

  /// Projects with their task lists, from the picker or looked up when a task is changed.
  final Map<String, TimesheetProject> _known = {};
  late final String _initial;
  _Draft? _loadingTasksFor;
  bool _saving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    for (final e in widget.day.entries) {
      _drafts.add(_Draft(project: e.project, task: e.task, hours: e.hours, label: e.label, description: e.description));
    }
    _initial = _signature;
  }

  @override
  void dispose() {
    for (final d in _drafts) {
      d.dispose();
    }
    super.dispose();
  }

  String get _signature => _drafts.map((d) => d.signature).join('\n');

  bool get _dirty => _signature != _initial;

  double get _total => _drafts.fold(0, (sum, d) => sum + (d.parsedHours ?? 0));

  bool get _overDay => _total > maxDayHours + 1e-9;

  bool get _valid => _drafts.every((d) => d.valid) && !_overDay;

  double _nextStep(_Draft d, int direction) {
    final steps = (d.parsedHours ?? 0) / hoursStep;
    return (direction > 0 ? steps.floor() + 1 : steps.ceil() - 1) * hoursStep;
  }

  bool _canStep(_Draft d, int direction) {
    final current = d.parsedHours ?? 0;
    final next = _nextStep(d, direction);
    if (direction < 0) return next >= hoursStep;
    return next <= maxDayHours && _total - current + next <= maxDayHours + 1e-9;
  }

  void _step(_Draft d, int direction) {
    setState(() {
      d.hours.text = hoursInput(_nextStep(d, direction));
      _error = null;
    });
  }

  void _changed() => setState(() => _error = null);

  /// The first entry starts at the hours attended (to the half hour), otherwise at one hour.
  double _startingHours() {
    final remaining = maxDayHours - _total;
    final attended = widget.day.attendedHours;
    var hours = _drafts.isEmpty && attended != null && attended > 0 ? (attended * 2).round() / 2 : 1.0;
    if (hours > remaining) hours = remaining;
    if (hours < hoursStep) hours = hoursStep;
    return hours;
  }

  Future<void> _addProject() async {
    final picked = await Navigator.of(context).push<ProjectPick>(
      MaterialPageRoute(fullscreenDialog: true, builder: (_) => const ProjectPickerScreen()),
    );
    if (picked == null || !mounted) return;
    setState(() {
      _known[picked.project.id] = picked.project;
      _drafts.add(_Draft(project: picked.project, task: picked.task, hours: _startingHours()));
      _error = null;
    });
  }

  /// Hours outside a project (no project assigned yet, office or site work), named by a label.
  void _addWork() {
    setState(() {
      _drafts.add(_Draft(hours: _startingHours()));
      _error = null;
    });
  }

  Future<void> _chooseTaskFor(_Draft d) async {
    final l10n = context.l10n;
    final entryProject = d.project;
    if (entryProject == null) return;
    var project = _known[entryProject.id];
    if (project == null) {
      setState(() => _loadingTasksFor = d);
      try {
        final found = await _scope.timesheets.projects(query: entryProject.name);
        for (final p in found) {
          _known[p.id] = p;
        }
        project = _known[entryProject.id];
      } on Exception catch (e) {
        AppScope.showMessage(timesheetErrorText(l10n, e));
        return;
      } finally {
        if (mounted) setState(() => _loadingTasksFor = null);
      }
    }
    if (!mounted) return;
    final choice = await chooseTask(context, project?.tasks ?? const [], current: d.task);
    if (choice == null || !mounted) return;
    setState(() {
      d.task = choice.task;
      _error = null;
    });
  }

  void _remove(_Draft d) {
    setState(() {
      _drafts.remove(d);
      _error = null;
    });
    // Its text fields leave the tree in the next frame; dispose the controllers after that.
    WidgetsBinding.instance.addPostFrameCallback((_) => d.dispose());
  }

  Future<void> _save() async {
    final l10n = context.l10n;
    FocusScope.of(context).unfocus();
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final saved = await _scope.timesheets.saveDay(widget.day.date, [for (final d in _drafts) d.toEntry()]);
      if (!mounted) return;
      AppScope.showMessage(l10n.tsSaved);
      Navigator.of(context).pop(saved);
    } on Exception catch (e) {
      if (mounted) setState(() => _error = timesheetErrorText(l10n, e, saving: true));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _confirmDiscard() async {
    final l10n = context.l10n;
    final discard = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.tsDiscardTitle),
        content: Text(l10n.tsDiscardBody),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(l10n.tsKeepEditing)),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppTheme.absent),
            onPressed: () => Navigator.pop(context, true),
            child: Text(l10n.tsDiscard),
          ),
        ],
      ),
    );
    if (discard == true && mounted) Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final canAdd = !_saving && maxDayHours - _total >= hoursStep && _drafts.length < maxDayEntries;
    return PopScope<Object?>(
      canPop: !_saving && !_dirty,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop || _saving) return;
        _confirmDiscard();
      },
      child: Scaffold(
        appBar: AppBar(title: Text(DateFormat.MMMEd().format(widget.day.date))),
        body: ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
          children: [
            _DayTotalCard(total: _total, attended: widget.day.attendedHours, overDay: _overDay),
            const SizedBox(height: 12),
            if (_drafts.isEmpty) EmptyState(icon: Icons.work_history_outlined, message: l10n.tsNoEntries),
            for (final d in _drafts)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: _EntryCard(
                  draft: d,
                  enabled: !_saving,
                  loadingTasks: identical(_loadingTasksFor, d),
                  canDecrease: _canStep(d, -1),
                  canIncrease: _canStep(d, 1),
                  onStep: (direction) => _step(d, direction),
                  onChooseTask: () => _chooseTaskFor(d),
                  onRemove: () => _remove(d),
                  onChanged: _changed,
                ),
              ),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48)),
                    onPressed: canAdd ? _addWork : null,
                    icon: const Icon(Icons.edit_note),
                    label: Text(l10n.tsAddWork),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48)),
                    onPressed: canAdd ? _addProject : null,
                    icon: const Icon(Icons.add),
                    label: Text(l10n.tsAddProject),
                  ),
                ),
              ],
            ),
          ],
        ),
        bottomNavigationBar: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (_error != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Text(
                      _error!,
                      style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: AppTheme.absent, fontWeight: FontWeight.w600),
                    ),
                  ),
                FilledButton.icon(
                  style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
                  onPressed: _saving || !_dirty || !_valid ? null : _save,
                  icon: _saving
                      ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))
                      : const Icon(Icons.save_outlined),
                  label: Text(l10n.tsSaveHours),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _DayTotalCard extends StatelessWidget {
  const _DayTotalCard({required this.total, required this.attended, required this.overDay});

  final double total;
  final double? attended;
  final bool overDay;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final attended = this.attended;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.end,
              spacing: 12,
              runSpacing: 4,
              children: [
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(l10n.tsDayTotal, style: theme.textTheme.labelMedium),
                    Text(
                      formatDecimalHours(total),
                      style: theme.textTheme.headlineSmall?.copyWith(
                        fontWeight: FontWeight.w800,
                        color: overDay ? AppTheme.absent : null,
                      ),
                    ),
                  ],
                ),
                Text(
                  attended == null ? l10n.tsNoAttendance : l10n.tsAttended(formatDecimalHours(attended)),
                  style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant),
                ),
              ],
            ),
            if (overDay)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(
                  l10n.tsDayOver24,
                  style: theme.textTheme.bodyMedium?.copyWith(color: AppTheme.absent, fontWeight: FontWeight.w600),
                ),
              )
            else if (attended != null && total > attended + 1e-9)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: WarningLine(text: l10n.tsOverAttended(formatDecimalHours(attended))),
              )
            else if (attended == null && total > 0)
              Padding(padding: const EdgeInsets.only(top: 8), child: WarningLine(text: l10n.tsLoggedWithoutAttendance)),
          ],
        ),
      ),
    );
  }
}

class _EntryCard extends StatelessWidget {
  const _EntryCard({
    required this.draft,
    required this.enabled,
    required this.loadingTasks,
    required this.canDecrease,
    required this.canIncrease,
    required this.onStep,
    required this.onChooseTask,
    required this.onRemove,
    required this.onChanged,
  });

  final _Draft draft;
  final bool enabled;
  final bool loadingTasks;
  final bool canDecrease;
  final bool canIncrease;
  final void Function(int direction) onStep;
  final VoidCallback onChooseTask;
  final VoidCallback onRemove;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final muted = theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant);
    final project = draft.project;
    final task = draft.task;
    return Card(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 8, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        project == null ? l10n.tsNoProject : (project.name.isEmpty ? l10n.project : project.name),
                        style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                      ),
                      if (project != null && project.code.isNotEmpty) Text(project.code, style: muted),
                    ],
                  ),
                ),
                IconButton(
                  tooltip: l10n.remove,
                  onPressed: enabled ? onRemove : null,
                  icon: const Icon(Icons.delete_outline),
                ),
              ],
            ),
            Padding(
              padding: const EdgeInsets.only(right: 8, bottom: 4),
              child: TextField(
                controller: draft.label,
                enabled: enabled,
                maxLength: 120,
                textCapitalization: TextCapitalization.sentences,
                decoration: InputDecoration(
                  labelText: project == null ? l10n.tsWorkLabel : l10n.tsWorkLabelOptional,
                  hintText: l10n.tsWorkLabelHint,
                  errorText: draft.needsLabel ? l10n.tsWorkLabelRequired : null,
                  counterText: '',
                ),
                onChanged: (_) => onChanged(),
              ),
            ),
            // A task belongs to a project
            if (project != null)
              Padding(
              padding: const EdgeInsets.only(right: 8),
              child: ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.checklist),
                title: Text(task == null ? l10n.tsNoTask : (task.title.isEmpty ? l10n.tsTask : task.title)),
                subtitle: Text(l10n.tsTask),
                trailing: loadingTasks
                    ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.arrow_drop_down),
                onTap: enabled && !loadingTasks ? onChooseTask : null,
              ),
            ),
            Padding(
              padding: const EdgeInsets.only(right: 8, top: 4),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  IconButton.outlined(
                    tooltip: l10n.tsLessHours,
                    onPressed: enabled && canDecrease ? () => onStep(-1) : null,
                    icon: const Icon(Icons.remove),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: draft.hours,
                      enabled: enabled,
                      textAlign: TextAlign.center,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      inputFormatters: [
                        FilteringTextInputFormatter.allow(RegExp(r'[0-9.,]')),
                        LengthLimitingTextInputFormatter(5),
                      ],
                      decoration: InputDecoration(
                        labelText: l10n.hours,
                        suffixText: 'h',
                        errorText: draft.hoursValid ? null : l10n.invalidHours,
                        errorMaxLines: 2,
                      ),
                      onChanged: (_) => onChanged(),
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton.outlined(
                    tooltip: l10n.tsMoreHours,
                    onPressed: enabled && canIncrease ? () => onStep(1) : null,
                    icon: const Icon(Icons.add),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: TextField(
                controller: draft.description,
                enabled: enabled,
                minLines: 1,
                maxLines: 3,
                maxLength: 500,
                textCapitalization: TextCapitalization.sentences,
                decoration: InputDecoration(labelText: l10n.tsDescription, counterText: ''),
                onChanged: (_) => onChanged(),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Searchable list of projects the user can log hours to; choosing one with tasks then offers
/// its tasks. Pops with a [ProjectPick].
class ProjectPickerScreen extends StatefulWidget {
  const ProjectPickerScreen({super.key});

  @override
  State<ProjectPickerScreen> createState() => _ProjectPickerScreenState();
}

class _ProjectPickerScreenState extends State<ProjectPickerScreen> {
  late final AppScope _scope = AppScope.of(context);
  final _query = TextEditingController();
  Timer? _debounce;
  List<TimesheetProject>? _results;
  Object? _error;
  bool _loading = true;

  /// The query the shown results are for ('' for the user's own projects).
  String _shownFor = '';
  int _requestSeq = 0;

  @override
  void initState() {
    super.initState();
    _search('');
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _query.dispose();
    super.dispose();
  }

  String get _effectiveQuery {
    final q = _query.text.trim();
    return q.length >= 2 ? q : '';
  }

  void _onChanged(String _) {
    _debounce?.cancel();
    final q = _effectiveQuery;
    if (q == _shownFor && _results != null && _error == null) {
      // Back to the query on screen: drop any search still running for another one.
      _requestSeq++;
      if (_loading) setState(() => _loading = false);
      return;
    }
    _debounce = Timer(const Duration(milliseconds: 350), () => _search(q));
  }

  Future<void> _search(String q) async {
    final seq = ++_requestSeq;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await _scope.timesheets.projects(query: q);
      if (!mounted || seq != _requestSeq) return;
      setState(() {
        _results = results;
        _shownFor = q;
      });
    } on Exception catch (e) {
      if (mounted && seq == _requestSeq) setState(() => _error = e);
    } finally {
      if (mounted && seq == _requestSeq) setState(() => _loading = false);
    }
  }

  Future<void> _pick(TimesheetProject project) async {
    if (project.tasks.isEmpty) {
      Navigator.of(context).pop<ProjectPick>((project: project, task: null));
      return;
    }
    final choice = await chooseTask(context, project.tasks);
    if (choice == null || !mounted) return;
    Navigator.of(context).pop<ProjectPick>((project: project, task: choice.task));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final results = _results;
    final error = _error;
    final theme = Theme.of(context);

    List<Widget> body;
    if (error != null) {
      body = [ErrorRetry(message: timesheetErrorText(l10n, error), onRetry: () => _search(_effectiveQuery))];
    } else if (results == null) {
      body = const [];
    } else if (results.isEmpty) {
      body = [
        EmptyState(
          icon: Icons.search_off,
          message: _shownFor.isEmpty ? l10n.tsNoProjectsHint : l10n.tsNoProjectsFound(_shownFor),
        ),
      ];
    } else {
      body = [
        for (final p in results)
          ListTile(
            leading: const Icon(Icons.apartment_outlined),
            title: Text(p.name.isEmpty ? l10n.project : p.name),
            subtitle: p.code.isEmpty ? null : Text(p.code),
            trailing: p.tasks.isEmpty ? null : Icon(Icons.chevron_right, color: theme.colorScheme.onSurfaceVariant),
            onTap: () => _pick(p),
          ),
      ];
    }

    return Scaffold(
      appBar: AppBar(title: Text(l10n.tsChooseProject)),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: TextField(
              controller: _query,
              textInputAction: TextInputAction.search,
              decoration: InputDecoration(
                labelText: l10n.tsSearchProjects,
                helperText: l10n.tsSearchHint,
                helperMaxLines: 2,
                prefixIcon: const Icon(Icons.search),
              ),
              onChanged: _onChanged,
              onSubmitted: (_) {
                _debounce?.cancel();
                _search(_effectiveQuery);
              },
            ),
          ),
          SizedBox(height: 4, child: _loading ? const LinearProgressIndicator() : null),
          Expanded(child: ListView(padding: const EdgeInsets.only(bottom: 24), children: body)),
        ],
      ),
    );
  }
}
