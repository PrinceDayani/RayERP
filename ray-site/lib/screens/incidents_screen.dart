import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/attendance_record.dart';
import '../models/site_records.dart';
import '../services/geo_stamp.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';
import '../widgets/ui.dart';
import 'stamped_photo_screen.dart';

String categoryWord(AppLocalizations l10n, String category) => switch (category) {
      'hazard' => l10n.incHazard,
      'near_miss' => l10n.incNearMiss,
      'injury' => l10n.incInjury,
      'property_damage' => l10n.incPropertyDamage,
      _ => l10n.catOther,
    };

String severityWord(AppLocalizations l10n, String severity) => switch (severity) {
      'low' => l10n.sevLow,
      'high' => l10n.sevHigh,
      'critical' => l10n.sevCritical,
      _ => l10n.sevMedium,
    };

class IncidentCard extends StatelessWidget {
  const IncidentCard({super.key, required this.incident, this.showReporter = false, this.actions});

  final SafetyIncident incident;
  final bool showReporter;
  final Widget? actions;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final muted = theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant);
    return Card(
      shape: incident.serious && incident.status != 'resolved'
          ? RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(16),
              side: BorderSide(color: AppTheme.forSeverity(incident.severity), width: 1.5),
            )
          : null,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                StatusChip(
                  label: severityWord(l10n, incident.severity),
                  color: AppTheme.forSeverity(incident.severity),
                  icon: Icons.warning_amber_rounded,
                ),
                StatusChip(label: categoryWord(l10n, incident.category), color: AppTheme.offline),
                StatusChip(label: statusWord(l10n, incident.status), color: AppTheme.forApproval(incident.status)),
              ],
            ),
            const SizedBox(height: 10),
            Text(incident.description, style: theme.textTheme.bodyMedium),
            const SizedBox(height: 6),
            Text(
              [if (showReporter && incident.reportedBy.isNotEmpty) incident.reportedBy, formatDateTime(incident.occurredAt)]
                  .join('  |  '),
              style: muted,
            ),
            if (incident.location != null) LocationLine(label: l10n.whereLabel, location: incident.location!),
            if (incident.acknowledgedBy.isNotEmpty) Text(l10n.acknowledgedBy(incident.acknowledgedBy), style: muted),
            if (incident.resolvedBy.isNotEmpty)
              Text(
                [l10n.resolvedBy(incident.resolvedBy), if (incident.resolutionNote != null) incident.resolutionNote!]
                    .join('  |  '),
                style: muted,
              ),
            if (actions != null) ...[const SizedBox(height: 12), actions!],
          ],
        ),
      ),
    );
  }
}

class IncidentsScreen extends StatelessWidget {
  const IncidentsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final scope = AppScope.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(l10n.safetyReports)),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const ReportIncidentScreen())),
        icon: const Icon(Icons.add_alert_outlined),
        label: Text(l10n.reportIssue),
      ),
      body: PagedList<SafetyIncident>(
        load: (page) => scope.siteRequests.myIncidents(page: page),
        refreshOn: scope.siteRequests.revision,
        emptyIcon: Icons.health_and_safety_outlined,
        emptyText: l10n.noSafetyReports,
        bottomPadding: 96,
        itemBuilder: (context, incident) => IncidentCard(incident: incident),
      ),
    );
  }
}

/// Team safety reports for leaders and management: acknowledge, then resolve.
class IncidentReviewView extends StatefulWidget {
  const IncidentReviewView({super.key});

  @override
  State<IncidentReviewView> createState() => _IncidentReviewViewState();
}

class _IncidentReviewViewState extends State<IncidentReviewView> {
  late final AppScope _scope = AppScope.of(context);
  String _status = 'active';

  Future<void> _update(SafetyIncident incident, String status) async {
    final l10n = context.l10n;
    String? note;
    if (status == 'resolved') {
      note = await askForText(
        context,
        title: l10n.resolveIssue,
        label: l10n.whatWasDone,
        confirm: l10n.resolve,
        required: false,
      );
      if (note == null) return;
    }
    try {
      await _scope.siteRequests.updateIncident(incident.id, status, note: note);
      AppScope.showMessage(statusWord(l10n, status));
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    }
  }

  Widget? _actions(AppLocalizations l10n, SafetyIncident incident) {
    if (incident.status == 'resolved') return null;
    return Row(
      children: [
        if (incident.status == 'open') ...[
          Expanded(
            child: OutlinedButton.icon(
              onPressed: () => _update(incident, 'acknowledged'),
              icon: const Icon(Icons.visibility_outlined),
              label: Text(l10n.acknowledge),
            ),
          ),
          const SizedBox(width: 12),
        ],
        Expanded(
          child: FilledButton.icon(
            onPressed: () => _update(incident, 'resolved'),
            icon: const Icon(Icons.task_alt),
            label: Text(l10n.resolve),
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return PagedList<SafetyIncident>(
      key: ValueKey(_status),
      load: (page) => _scope.siteRequests.incidentsToReview(status: _status, page: page),
      refreshOn: _scope.siteRequests.revision,
      emptyIcon: Icons.health_and_safety_outlined,
      emptyText: l10n.nothingToReview,
      header: Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: Row(
          children: [
            for (final (value, label) in [('active', l10n.wordOpen), ('resolved', l10n.wordResolved)])
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ChoiceChip(
                  label: Text(label),
                  selected: _status == value,
                  onSelected: (_) => setState(() => _status = value),
                ),
              ),
          ],
        ),
      ),
      itemBuilder: (context, incident) =>
          IncidentCard(incident: incident, showReporter: true, actions: _actions(l10n, incident)),
    );
  }
}

class ReportIncidentScreen extends StatefulWidget {
  const ReportIncidentScreen({super.key});

  @override
  State<ReportIncidentScreen> createState() => _ReportIncidentScreenState();
}

class _ReportIncidentScreenState extends State<ReportIncidentScreen> {
  late final AppScope _scope = AppScope.of(context);
  final _formKey = GlobalKey<FormState>();
  final _description = TextEditingController();
  String _category = 'hazard';
  String _severity = 'medium';
  DateTime _occurredAt = DateTime.now();
  AttendanceLocation? _location;
  bool _locating = false;
  String? _locationError;
  XFile? _photo;
  String? _step;
  String? _error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _locate());
  }

  @override
  void dispose() {
    _description.dispose();
    super.dispose();
  }

  Future<void> _locate() async {
    final l10n = context.l10n;
    setState(() {
      _locating = true;
      _locationError = null;
    });
    try {
      final location = await _scope.location.capture();
      if (mounted) setState(() => _location = location);
    } on Exception catch (e) {
      if (mounted) setState(() => _locationError = describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  Future<void> _pickWhen() async {
    final now = DateTime.now();
    final day = await showDatePicker(
      context: context,
      initialDate: _occurredAt,
      firstDate: now.subtract(const Duration(days: 30)),
      lastDate: now,
    );
    if (day == null || !mounted) return;
    final time = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(_occurredAt));
    if (time == null) return;
    final picked = DateTime(day.year, day.month, day.day, time.hour, time.minute);
    setState(() => _occurredAt = picked.isAfter(now) ? now : picked);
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

  Future<void> _submit() async {
    final l10n = context.l10n;
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _step = l10n.stepSubmitting;
      _error = null;
    });
    try {
      final incident = await _scope.siteRequests.reportIncident(
        category: _category,
        severity: _severity,
        description: _description.text.trim(),
        occurredAt: _occurredAt,
        location: _location,
      );
      final photo = _photo;
      final location = _location;
      if (photo == null || location == null) {
        AppScope.showMessage(l10n.safetyReportSent);
        if (mounted) Navigator.pop(context);
        return;
      }
      setState(() => _step = l10n.stepStamping);
      final details = GeoStampDetails(
        kind: StampKind.safety,
        personName: _scope.session.user!.name,
        at: incident.occurredAt,
        location: location,
        extraCaption: [
          '${incident.severity.toUpperCase()} - ${incident.category.replaceAll('_', ' ')}',
          incident.description,
        ],
      );
      final stamped = await GeoStamp.renderToFile(await photo.readAsBytes(), details);
      if (!mounted) return;
      await Navigator.of(context).pushReplacement(
        MaterialPageRoute<void>(
          builder: (_) => StampedPhotoScreen(photo: stamped, details: details, title: l10n.safetyReportSent),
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
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(l10n.reportIssue)),
      body: Stack(
        children: [
          Form(
            key: _formKey,
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Text(l10n.whatHappened, style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final c in incidentCategories)
                      ChoiceChip(
                        label: Text(categoryWord(l10n, c)),
                        selected: _category == c,
                        onSelected: (_) => setState(() => _category = c),
                      ),
                  ],
                ),
                const SizedBox(height: 16),
                Text(l10n.severity, style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
                const SizedBox(height: 8),
                SegmentedButton<String>(
                  segments: [
                    for (final s in incidentSeverities) ButtonSegment(value: s, label: Text(severityWord(l10n, s))),
                  ],
                  selected: {_severity},
                  onSelectionChanged: (s) => setState(() => _severity = s.first),
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _description,
                  minLines: 3,
                  maxLines: 8,
                  maxLength: 2000,
                  decoration: InputDecoration(
                    labelText: l10n.describeIssue,
                    hintText: l10n.describeIssueHint,
                    alignLabelWithHint: true,
                  ),
                  validator: (v) => (v ?? '').trim().length < 5 ? l10n.requestReasonTooShort : null,
                ),
                Card(
                  child: Column(
                    children: [
                      ListTile(
                        leading: const Icon(Icons.schedule),
                        title: Text(l10n.whenLabel),
                        subtitle: Text(formatDateTime(_occurredAt)),
                        onTap: _pickWhen,
                      ),
                      const Divider(height: 1),
                      ListTile(
                        leading: _locating
                            ? const SizedBox.square(dimension: 24, child: CircularProgressIndicator(strokeWidth: 2.5))
                            : Icon(_location == null ? Icons.location_off_outlined : Icons.place_outlined,
                                color: _location == null ? theme.colorScheme.error : AppTheme.present),
                        title: Text(l10n.whereLabel),
                        subtitle: Text(
                          _locating
                              ? l10n.stepGps
                              : _location == null
                                  ? (_locationError ?? l10n.locNoFix)
                                  : (_location!.address ?? _location!.coordinates),
                        ),
                        trailing: _locating ? null : IconButton(onPressed: _locate, icon: const Icon(Icons.my_location)),
                      ),
                      const Divider(height: 1),
                      ListTile(
                        leading: Icon(_photo == null ? Icons.photo_camera_outlined : Icons.check_circle,
                            color: _photo == null ? null : AppTheme.present),
                        title: Text(_photo == null ? l10n.addPhotoOptional : l10n.sitePhotoAdded),
                        subtitle: Text(l10n.photoSharedNotUploaded),
                        trailing: _photo == null
                            ? null
                            : TextButton(onPressed: () => setState(() => _photo = null), child: Text(l10n.remove)),
                        onTap: _photo == null ? _addPhoto : null,
                      ),
                    ],
                  ),
                ),
                if (_error != null) ...[
                  const SizedBox(height: 8),
                  Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
                ],
                const SizedBox(height: 16),
                PrimaryButton(
                  icon: Icons.send,
                  label: l10n.sendSafetyReport,
                  onPressed: _step == null ? _submit : null,
                ),
                const SizedBox(height: 24),
              ],
            ),
          ),
          if (_step != null) ProgressOverlay(message: _step!),
        ],
      ),
    );
  }
}
