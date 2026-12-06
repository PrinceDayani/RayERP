import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import '../app_scope.dart';
import '../l10n/l10n.dart';
import '../models/attendance_record.dart';
import '../models/project_ref.dart';
import '../services/geo_stamp.dart';
import '../utils/dates.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';
import 'stamped_photo_screen.dart';

String categoryLabel(AppLocalizations l10n, String category) => switch (category) {
      'construction' => l10n.catConstruction,
      'procurement' => l10n.catProcurement,
      'design' => l10n.catDesign,
      'inspection' => l10n.catInspection,
      'administrative' => l10n.catAdministrative,
      _ => l10n.catOther,
    };

String severityLabel(AppLocalizations l10n, String severity) => switch (severity) {
      'low' => l10n.sevLow,
      'high' => l10n.sevHigh,
      'critical' => l10n.sevCritical,
      _ => l10n.sevMedium,
    };

class _ActivityRow {
  final description = TextEditingController();
  final hours = TextEditingController();
  String category = activityCategories.first;

  void dispose() {
    description.dispose();
    hours.dispose();
  }
}

class _BlockerRow {
  final description = TextEditingController();
  String severity = 'medium';

  void dispose() => description.dispose();
}

class DailyReportScreen extends StatefulWidget {
  const DailyReportScreen({super.key});

  @override
  State<DailyReportScreen> createState() => _DailyReportScreenState();
}

class _DailyReportScreenState extends State<DailyReportScreen> {
  static const _lookbackDays = 7;

  late final AppScope _scope = AppScope.of(context);
  final _formKey = GlobalKey<FormState>();
  final _nextSteps = TextEditingController();
  final _notes = TextEditingController();
  final List<_ActivityRow> _activities = [_ActivityRow()];
  final List<_BlockerRow> _blockers = [];

  List<ProjectRef>? _projects;
  Object? _loadError;
  String? _projectId;
  DateTime _day = DateUtils.dateOnly(DateTime.now());
  XFile? _photo;
  String? _step;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadProjects();
  }

  @override
  void dispose() {
    _nextSteps.dispose();
    _notes.dispose();
    for (final row in _activities) {
      row.dispose();
    }
    for (final row in _blockers) {
      row.dispose();
    }
    super.dispose();
  }

  Future<void> _loadProjects() async {
    setState(() => _loadError = null);
    try {
      final projects = await _scope.reports.myProjects();
      if (!mounted) return;
      setState(() {
        _projects = projects;
        if (projects.length == 1) _projectId = projects.single.id;
      });
    } on Exception catch (e) {
      if (mounted) setState(() => _loadError = e);
    }
  }

  Future<void> _pickDay() async {
    final today = DateUtils.dateOnly(DateTime.now());
    final picked = await showDatePicker(
      context: context,
      initialDate: _day,
      firstDate: today.subtract(const Duration(days: _lookbackDays)),
      lastDate: today,
    );
    if (picked != null) setState(() => _day = picked);
  }

  Future<void> _addPhoto() async {
    final shot = await ImagePicker().pickImage(
      source: ImageSource.camera,
      maxWidth: 1600,
      maxHeight: 1600,
      imageQuality: 90,
      requestFullMetadata: false,
    );
    if (shot != null) setState(() => _photo = shot);
  }

  List<ReportActivity> get _activityValues => [
        for (final row in _activities)
          ReportActivity(
            description: row.description.text.trim(),
            category: row.category,
            hoursSpent: double.parse(row.hours.text.trim()),
          ),
      ];

  List<ReportBlocker> get _blockerValues => [
        for (final row in _blockers)
          if (row.description.text.trim().isNotEmpty)
            ReportBlocker(description: row.description.text.trim(), severity: row.severity),
      ];

  List<String> get _nextStepValues =>
      _nextSteps.text.split('\n').map((line) => line.trim()).where((line) => line.isNotEmpty).toList();

  /// Caption sent with the photo to the WhatsApp group (English, like the stamp).
  List<String> _caption(String projectName) => [
        'Project: $projectName',
        'Date: ${isoDay(_day)}',
        for (final a in _activityValues) 'Work: ${a.description} (${a.category}, ${a.hoursSpent}h)',
        for (final b in _blockerValues) 'Blocker [${b.severity}]: ${b.description}',
        for (final step in _nextStepValues) 'Next: $step',
      ];

  Future<void> _submit() async {
    final l10n = context.l10n;
    if (!_formKey.currentState!.validate()) return;
    if (_activities.isEmpty) {
      setState(() => _error = l10n.reportNeedsActivity);
      return;
    }
    final project = _projects!.firstWhere((p) => p.id == _projectId);
    setState(() => _error = null);
    try {
      // Location first, so a GPS problem stops before anything is submitted.
      AttendanceLocation? location;
      if (_photo != null) {
        setState(() => _step = l10n.stepGps);
        location = await _scope.location.capture();
      }

      setState(() => _step = l10n.stepSubmitting);
      await _scope.reports.submitDaily(
        projectId: project.id,
        day: _day,
        activities: _activityValues,
        blockers: _blockerValues,
        nextSteps: _nextStepValues,
        notes: _notes.text.trim(),
      );

      final photo = _photo;
      if (photo == null || location == null) {
        AppScope.showMessage(l10n.reportSubmitted);
        if (mounted) Navigator.pop(context);
        return;
      }

      setState(() => _step = l10n.stepStamping);
      final details = GeoStampDetails(
        kind: StampKind.siteReport,
        personName: _scope.session.user!.name,
        at: DateTime.now(),
        location: location,
        extraCaption: _caption(project.name),
      );
      final stamped = await GeoStamp.renderToFile(await photo.readAsBytes(), details);
      if (!mounted) return;
      await Navigator.of(context).pushReplacement(
        MaterialPageRoute<void>(
          builder: (_) => StampedPhotoScreen(photo: stamped, details: details, title: l10n.reportSubmittedTitle),
        ),
      );
    } on Exception catch (e) {
      if (mounted) setState(() => _error = describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _step = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final projects = _projects;
    Widget body;
    if (projects == null && _loadError != null) {
      body = ErrorRetry(message: describeError(l10n, _loadError!), onRetry: _loadProjects);
    } else if (projects == null) {
      body = const Center(child: CircularProgressIndicator());
    } else if (projects.isEmpty) {
      body = Padding(
        padding: const EdgeInsets.all(32),
        child: Center(child: Text(l10n.noProjects, textAlign: TextAlign.center)),
      );
    } else {
      body = _form(l10n, projects);
    }
    return Scaffold(
      appBar: AppBar(title: Text(l10n.reportTitle)),
      body: Stack(children: [body, if (_step != null) ProgressOverlay(message: _step!)]),
    );
  }

  Widget _form(AppLocalizations l10n, List<ProjectRef> projects) {
    final theme = Theme.of(context);
    String? requiredText(String? value) => (value ?? '').trim().isEmpty ? l10n.required : null;

    return Form(
      key: _formKey,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          DropdownButtonFormField<String>(
            initialValue: _projectId,
            isExpanded: true,
            decoration: InputDecoration(labelText: l10n.project),
            items: [for (final p in projects) DropdownMenuItem(value: p.id, child: Text(p.name))],
            onChanged: (value) => setState(() => _projectId = value),
            validator: (value) => value == null ? l10n.required : null,
          ),
          const SizedBox(height: 8),
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.event_outlined),
            title: Text(l10n.reportDate),
            subtitle: Text(formatDay(_day)),
            onTap: _pickDay,
          ),
          const Divider(),
          Text(l10n.activities, style: theme.textTheme.titleMedium),
          const SizedBox(height: 8),
          for (final (index, row) in _activities.indexed)
            Padding(
              key: ObjectKey(row),
              padding: const EdgeInsets.only(bottom: 12),
              child: Card(
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    children: [
                      TextFormField(
                        controller: row.description,
                        decoration: InputDecoration(labelText: l10n.activityDescription),
                        validator: requiredText,
                      ),
                      const SizedBox(height: 8),
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: DropdownButtonFormField<String>(
                              initialValue: row.category,
                              isExpanded: true,
                              decoration: InputDecoration(labelText: l10n.category),
                              items: [
                                for (final c in activityCategories)
                                  DropdownMenuItem(value: c, child: Text(categoryLabel(l10n, c))),
                              ],
                              onChanged: (value) => setState(() => row.category = value ?? row.category),
                            ),
                          ),
                          const SizedBox(width: 8),
                          SizedBox(
                            width: 96,
                            child: TextFormField(
                              controller: row.hours,
                              keyboardType: const TextInputType.numberWithOptions(decimal: true),
                              decoration: InputDecoration(labelText: l10n.hours),
                              validator: (value) {
                                final hours = double.tryParse((value ?? '').trim());
                                return hours == null || hours <= 0 || hours > 24 ? l10n.invalidHours : null;
                              },
                            ),
                          ),
                        ],
                      ),
                      if (_activities.length > 1)
                        Align(
                          alignment: Alignment.centerRight,
                          child: TextButton.icon(
                            onPressed: () => setState(() => _activities.removeAt(index).dispose()),
                            icon: const Icon(Icons.delete_outline),
                            label: Text(l10n.remove),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              onPressed: () => setState(() => _activities.add(_ActivityRow())),
              icon: const Icon(Icons.add),
              label: Text(l10n.addActivity),
            ),
          ),
          const Divider(),
          Text(l10n.blockers, style: theme.textTheme.titleMedium),
          const SizedBox(height: 8),
          for (final (index, row) in _blockers.indexed)
            Padding(
              key: ObjectKey(row),
              padding: const EdgeInsets.only(bottom: 12),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    flex: 3,
                    child: TextFormField(
                      controller: row.description,
                      decoration: InputDecoration(labelText: l10n.blockerDescription),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    flex: 2,
                    child: DropdownButtonFormField<String>(
                      initialValue: row.severity,
                      isExpanded: true,
                      decoration: InputDecoration(labelText: l10n.severity),
                      items: [
                        for (final s in blockerSeverities) DropdownMenuItem(value: s, child: Text(severityLabel(l10n, s))),
                      ],
                      onChanged: (value) => setState(() => row.severity = value ?? row.severity),
                    ),
                  ),
                  IconButton(
                    tooltip: l10n.remove,
                    onPressed: () => setState(() => _blockers.removeAt(index).dispose()),
                    icon: const Icon(Icons.close),
                  ),
                ],
              ),
            ),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              onPressed: () => setState(() => _blockers.add(_BlockerRow())),
              icon: const Icon(Icons.add),
              label: Text(l10n.addBlocker),
            ),
          ),
          const Divider(),
          TextFormField(
            controller: _nextSteps,
            minLines: 2,
            maxLines: 5,
            decoration: InputDecoration(labelText: l10n.nextSteps),
          ),
          const SizedBox(height: 12),
          TextFormField(
            controller: _notes,
            minLines: 2,
            maxLines: 5,
            maxLength: 1000,
            decoration: InputDecoration(labelText: l10n.notes),
          ),
          const SizedBox(height: 8),
          if (_photo == null)
            OutlinedButton.icon(
              onPressed: _addPhoto,
              icon: const Icon(Icons.photo_camera_outlined),
              label: Text(l10n.addSitePhoto),
            )
          else
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.check_circle, color: Colors.green),
              title: Text(l10n.sitePhotoAdded),
              trailing: TextButton(onPressed: () => setState(() => _photo = null), child: Text(l10n.remove)),
            ),
          if (_error != null) ...[
            const SizedBox(height: 8),
            Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
          ],
          const SizedBox(height: 16),
          PrimaryButton(icon: Icons.send, label: l10n.submitReport, onPressed: _step == null ? _submit : null),
          const SizedBox(height: 24),
        ],
      ),
    );
  }
}
