import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/project_ref.dart';
import '../models/site_records.dart';
import '../services/attendance_service.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';
import '../widgets/site_form_widgets.dart';
import '../widgets/ui.dart';

class MaterialRequestCard extends StatelessWidget {
  const MaterialRequestCard({super.key, required this.request, this.showRequester = false, this.actions});

  final MaterialRequest request;
  final bool showRequester;
  final Widget? actions;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final muted = theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    showRequester && request.requestedBy.isNotEmpty ? request.requestedBy : formatDateTime(request.createdAt),
                    style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                  ),
                ),
                if (request.urgent) ...[
                  StatusChip(label: l10n.urgent, color: AppTheme.absent, icon: Icons.priority_high),
                  const SizedBox(width: 6),
                ],
                StatusChip(label: statusWord(l10n, request.status), color: siteStatusColor(request.status)),
              ],
            ),
            const SizedBox(height: 10),
            for (final item in request.items)
              Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Row(
                  children: [
                    const Icon(Icons.inventory_2_outlined, size: 16, color: AppTheme.brand),
                    const SizedBox(width: 8),
                    Expanded(child: Text(item.label)),
                  ],
                ),
              ),
            const SizedBox(height: 6),
            Wrap(
              spacing: 12,
              runSpacing: 4,
              children: [
                if (request.project.isNotEmpty) Text('${l10n.project}: ${request.project}', style: muted),
                if (request.neededBy != null) Text(l10n.neededByOn(formatDay(request.neededBy!)), style: muted),
                if (showRequester) Text(formatDateTime(request.createdAt), style: muted),
              ],
            ),
            if (request.notes != null && request.notes!.isNotEmpty) ...[
              const SizedBox(height: 6),
              Text(request.notes!, style: theme.textTheme.bodySmall),
            ],
            if (request.decidedBy.isNotEmpty || request.decisionNote != null) ...[
              const SizedBox(height: 6),
              Text(
                [
                  if (request.decidedBy.isNotEmpty) l10n.decidedBy(request.decidedBy),
                  if (request.decisionNote != null) request.decisionNote!,
                ].join('  |  '),
                style: muted,
              ),
            ],
            if (request.receivedNote != null && request.receivedNote!.isNotEmpty) ...[
              const SizedBox(height: 6),
              Text(l10n.receivedNoteLine(request.receivedNote!), style: muted),
            ],
            if (actions != null) ...[const SizedBox(height: 12), actions!],
          ],
        ),
      ),
    );
  }
}

/// The caller's own requests: withdraw one still pending, confirm delivery of an approved one.
class MaterialRequestsScreen extends StatefulWidget {
  const MaterialRequestsScreen({super.key});

  @override
  State<MaterialRequestsScreen> createState() => _MaterialRequestsScreenState();
}

class _MaterialRequestsScreenState extends State<MaterialRequestsScreen> {
  final Set<String> _busy = {};

  Future<void> _act(MaterialRequest request, Future<void> Function() action, String done) async {
    final l10n = context.l10n;
    if (!_busy.add(request.id)) return;
    setState(() {});
    try {
      await action();
      AppScope.showMessage(done);
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    } finally {
      _busy.remove(request.id);
      if (mounted) setState(() {});
    }
  }

  Future<void> _cancel(MaterialRequest request) async {
    final l10n = context.l10n;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.cancelRequest),
        content: Text(l10n.cancelRequestConfirm),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: Text(l10n.keepIt)),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            style: FilledButton.styleFrom(backgroundColor: AppTheme.absent),
            child: Text(l10n.cancelRequest),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    final scope = AppScope.of(context);
    await _act(request, () => scope.siteRequests.cancelMaterialRequest(request.id), l10n.requestCancelled);
  }

  Future<void> _received(MaterialRequest request) async {
    final l10n = context.l10n;
    final note = await askForText(
      context,
      title: l10n.markReceived,
      label: l10n.receivedNoteLabel,
      confirm: l10n.markReceived,
      required: false,
    );
    if (note == null || !mounted) return;
    final scope = AppScope.of(context);
    await _act(request, () => scope.siteRequests.markMaterialsReceived(request.id, note: note),
        l10n.materialsMarkedReceived);
  }

  Widget? _actions(AppLocalizations l10n, MaterialRequest request) {
    final busy = _busy.contains(request.id);
    if (request.cancellable) {
      return Align(
        alignment: Alignment.centerRight,
        child: OutlinedButton.icon(
          onPressed: busy ? null : () => _cancel(request),
          style: OutlinedButton.styleFrom(foregroundColor: AppTheme.absent),
          icon: busy
              ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))
              : const Icon(Icons.cancel_outlined),
          label: Text(l10n.cancelRequest),
        ),
      );
    }
    if (request.receivable) {
      return Align(
        alignment: Alignment.centerRight,
        child: FilledButton.icon(
          onPressed: busy ? null : () => _received(request),
          icon: busy
              ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))
              : const Icon(Icons.inventory_outlined),
          label: Text(l10n.markReceived),
        ),
      );
    }
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final scope = AppScope.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(l10n.materialRequests)),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const NewMaterialRequestScreen())),
        icon: const Icon(Icons.add),
        label: Text(l10n.newRequest),
      ),
      body: PagedList<MaterialRequest>(
        load: (page) => scope.siteRequests.myMaterialRequests(page: page),
        refreshOn: scope.siteRequests.revision,
        emptyIcon: Icons.inventory_2_outlined,
        emptyText: l10n.noMaterialRequests,
        bottomPadding: 96,
        itemBuilder: (context, request) => MaterialRequestCard(request: request, actions: _actions(l10n, request)),
      ),
    );
  }
}

/// Requests to review: leaders see their team's (read-only), management decides.
class MaterialReviewView extends StatefulWidget {
  const MaterialReviewView({super.key});

  @override
  State<MaterialReviewView> createState() => _MaterialReviewViewState();
}

class _MaterialReviewViewState extends State<MaterialReviewView> {
  late final AppScope _scope = AppScope.of(context);
  final Set<String> _busy = {};
  String _status = 'pending';
  bool _canDecide = false;

  Future<Paged<MaterialRequest>> _load(int page) async {
    final result = await _scope.siteRequests.materialRequestsToReview(status: _status, page: page);
    if (mounted && result.canDecide != _canDecide) setState(() => _canDecide = result.canDecide);
    return result.page;
  }

  Future<void> _decide(MaterialRequest request, String action) async {
    final l10n = context.l10n;
    String? note;
    if (action == 'reject') {
      note = await askForText(context, title: l10n.rejectRequest, label: l10n.reason, confirm: l10n.reject);
      if (note == null) return;
    }
    if (!_busy.add(request.id)) return;
    setState(() {});
    try {
      await _scope.siteRequests.decideMaterialRequest(request.id, action, note: note);
      const outcome = {'approve': 'approved', 'reject': 'rejected', 'fulfil': 'fulfilled'};
      AppScope.showMessage(statusWord(l10n, outcome[action]!));
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    } finally {
      _busy.remove(request.id);
      if (mounted) setState(() {});
    }
  }

  Widget? _actions(AppLocalizations l10n, MaterialRequest request) {
    if (!_canDecide) return null;
    final busy = _busy.contains(request.id);
    if (request.status == 'approved') {
      return Align(
        alignment: Alignment.centerRight,
        child: FilledButton.icon(
          onPressed: busy ? null : () => _decide(request, 'fulfil'),
          icon: const Icon(Icons.local_shipping_outlined),
          label: Text(l10n.markFulfilled),
        ),
      );
    }
    if (request.status != 'pending') return null;
    return Row(
      children: [
        Expanded(
          child: OutlinedButton.icon(
            onPressed: busy ? null : () => _decide(request, 'reject'),
            style: OutlinedButton.styleFrom(foregroundColor: AppTheme.absent),
            icon: const Icon(Icons.close),
            label: Text(l10n.reject),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: FilledButton.icon(
            onPressed: busy ? null : () => _decide(request, 'approve'),
            icon: const Icon(Icons.check),
            label: Text(l10n.approve),
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return PagedList<MaterialRequest>(
      key: ValueKey(_status),
      load: _load,
      refreshOn: _scope.siteRequests.revision,
      emptyIcon: Icons.inventory_2_outlined,
      emptyText: l10n.noMaterialsToReview,
      header: Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              for (final s in materialReviewStatuses)
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ChoiceChip(
                    label: Text(statusWord(l10n, s)),
                    selected: _status == s,
                    onSelected: (_) => setState(() => _status = s),
                  ),
                ),
            ],
          ),
        ),
      ),
      itemBuilder: (context, request) =>
          MaterialRequestCard(request: request, showRequester: true, actions: _actions(l10n, request)),
    );
  }
}

class _ItemRow {
  final name = TextEditingController();
  final quantity = TextEditingController();
  final unit = TextEditingController();

  void dispose() {
    name.dispose();
    quantity.dispose();
    unit.dispose();
  }
}

class NewMaterialRequestScreen extends StatefulWidget {
  const NewMaterialRequestScreen({super.key});

  @override
  State<NewMaterialRequestScreen> createState() => _NewMaterialRequestScreenState();
}

class _NewMaterialRequestScreenState extends State<NewMaterialRequestScreen> {
  late final AppScope _scope = AppScope.of(context);
  final _formKey = GlobalKey<FormState>();
  final List<_ItemRow> _items = [_ItemRow()];
  final _notes = TextEditingController();

  /// Idempotency-Key of this request, reused by every retry of the form.
  final _requestId = AttendanceService.newRequestId();
  List<ProjectRef> _projects = const [];
  String? _projectId;
  DateTime? _neededBy;
  bool _urgent = false;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadProjects();
  }

  @override
  void dispose() {
    for (final row in _items) {
      row.dispose();
    }
    _notes.dispose();
    super.dispose();
  }

  Future<void> _loadProjects() async {
    try {
      final projects = await _scope.reports.myProjects();
      if (mounted) setState(() => _projects = projects);
    } on Exception catch (e) {
      // The project is optional; without the list the request is sent without one.
      if (kDebugMode) debugPrint('Projects not loaded for the material request: $e');
    }
  }

  Future<void> _pickNeededBy() async {
    final today = DateUtils.dateOnly(DateTime.now());
    final picked = await showDatePicker(
      context: context,
      initialDate: _neededBy ?? today.add(const Duration(days: 1)),
      firstDate: today,
      lastDate: today.add(const Duration(days: 180)),
    );
    if (picked != null) setState(() => _neededBy = picked);
  }

  Future<void> _submit() async {
    final l10n = context.l10n;
    if (_busy || !_formKey.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await _scope.siteRequests.requestMaterials(
        items: [
          for (final row in _items)
            MaterialItem(
              name: row.name.text.trim(),
              quantity: double.parse(row.quantity.text.trim()),
              unit: row.unit.text.trim().isEmpty ? null : row.unit.text.trim(),
            ),
        ],
        projectId: _projectId,
        neededBy: _neededBy,
        urgent: _urgent,
        notes: _notes.text.trim(),
        requestId: _requestId,
      );
      AppScope.showMessage(l10n.requestSentToManagement);
      if (mounted) Navigator.pop(context);
    } on Exception catch (e) {
      if (mounted) setState(() => _error = describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(l10n.newRequest)),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Text(l10n.materialsNeeded, style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            for (final (index, row) in _items.indexed)
              Padding(
                key: ObjectKey(row),
                padding: const EdgeInsets.only(bottom: 10),
                child: Card(
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      children: [
                        TextFormField(
                          controller: row.name,
                          decoration: InputDecoration(labelText: l10n.itemName, hintText: l10n.itemNameHint),
                          validator: (v) => (v ?? '').trim().isEmpty ? l10n.required : null,
                        ),
                        const SizedBox(height: 8),
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              child: TextFormField(
                                controller: row.quantity,
                                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                                decoration: InputDecoration(labelText: l10n.quantity),
                                validator: (v) {
                                  final q = double.tryParse((v ?? '').trim());
                                  return q == null || q <= 0 ? l10n.required : null;
                                },
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: TextFormField(
                                controller: row.unit,
                                decoration: InputDecoration(labelText: l10n.unit, hintText: l10n.unitHint),
                              ),
                            ),
                            if (_items.length > 1)
                              IconButton(
                                tooltip: l10n.remove,
                                onPressed: () => setState(() => _items.removeAt(index).dispose()),
                                icon: const Icon(Icons.close),
                              ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton.icon(
                onPressed: () => setState(() => _items.add(_ItemRow())),
                icon: const Icon(Icons.add),
                label: Text(l10n.addItem),
              ),
            ),
            const SizedBox(height: 8),
            if (_projects.isNotEmpty) ...[
              DropdownButtonFormField<String>(
                initialValue: _projectId,
                isExpanded: true,
                decoration: InputDecoration(labelText: l10n.projectOptional),
                items: [for (final p in _projects) DropdownMenuItem(value: p.id, child: Text(p.name))],
                onChanged: (v) => setState(() => _projectId = v),
              ),
              const SizedBox(height: 8),
            ],
            Card(
              child: Column(
                children: [
                  ListTile(
                    leading: const Icon(Icons.event_outlined),
                    title: Text(l10n.neededBy),
                    subtitle: Text(_neededBy == null ? l10n.notSet : formatDay(_neededBy!)),
                    onTap: _pickNeededBy,
                  ),
                  const Divider(height: 1),
                  SwitchListTile(
                    secondary: const Icon(Icons.priority_high),
                    title: Text(l10n.urgent),
                    subtitle: Text(l10n.urgentHint),
                    value: _urgent,
                    onChanged: (v) => setState(() => _urgent = v),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            TextFormField(
              controller: _notes,
              maxLength: 1000,
              maxLines: 3,
              decoration: InputDecoration(labelText: l10n.notes),
            ),
            if (_error != null) ...[
              const SizedBox(height: 8),
              Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
            ],
            const SizedBox(height: 12),
            PrimaryButton(icon: Icons.send, label: l10n.sendRequest, onPressed: _submit, busy: _busy),
            const SizedBox(height: 24),
          ],
        ),
      ),
    );
  }
}
