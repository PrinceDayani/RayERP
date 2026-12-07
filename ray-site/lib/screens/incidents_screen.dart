import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart' show XFile;

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/attendance_record.dart';
import '../models/project_ref.dart';
import '../models/site_records.dart';
import '../services/attendance_service.dart';
import '../services/form_drafts.dart';
import '../services/geo_stamp.dart';
import '../services/site_photo_queue.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';
import '../widgets/site_form_widgets.dart';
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

/// Photos the reporter can attach to a safety report (the server's limit).
const maxIncidentPhotos = 3;

bool _isIncidentPhoto(QueuedSitePhoto photo) => photo.target == SitePhotoTarget.incident;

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
      shape: incident.serious && !incident.finished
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
                StatusChip(label: statusWord(l10n, incident.status), color: siteStatusColor(incident.status)),
              ],
            ),
            const SizedBox(height: 10),
            Text(incident.description, style: theme.textTheme.bodyMedium),
            const SizedBox(height: 6),
            Text(
              [
                if (showReporter && incident.reportedBy.isNotEmpty) incident.reportedBy,
                if (incident.project.isNotEmpty) incident.project,
                formatDateTime(incident.occurredAt),
                if (incident.photoCount > 0) l10n.incidentPhotoCount(incident.photoCount),
              ].join('  |  '),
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

class IncidentsScreen extends StatefulWidget {
  const IncidentsScreen({super.key});

  @override
  State<IncidentsScreen> createState() => _IncidentsScreenState();
}

class _IncidentsScreenState extends State<IncidentsScreen> {
  late final AppScope _scope = AppScope.of(context);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      final uploads = _scope.reports.photoUploads;
      await uploads.loadFor(_scope.session.user!.id);
      unawaited(uploads.sync());
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Scaffold(
      appBar: AppBar(title: Text(l10n.safetyReports)),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const ReportIncidentScreen())),
        icon: const Icon(Icons.add_alert_outlined),
        label: Text(l10n.reportIssue),
      ),
      body: PagedList<SafetyIncident>(
        load: (page) => _scope.siteRequests.myIncidents(page: page),
        refreshOn: _scope.siteRequests.revision,
        emptyIcon: Icons.health_and_safety_outlined,
        emptyText: l10n.noSafetyReports,
        bottomPadding: 96,
        header: PendingUploadsCard(queue: _scope.reports.photoUploads, where: _isIncidentPhoto),
        itemBuilder: (context, incident) => IncidentCard(incident: incident),
      ),
    );
  }
}

/// Team safety reports for leaders and management: acknowledge, then resolve. Incidents the
/// safety team is investigating can still be resolved here; closing belongs to the safety team.
class IncidentReviewView extends StatefulWidget {
  const IncidentReviewView({super.key});

  @override
  State<IncidentReviewView> createState() => _IncidentReviewViewState();
}

class _IncidentReviewViewState extends State<IncidentReviewView> {
  static const _actionable = {'open', 'acknowledged', 'investigating'};

  late final AppScope _scope = AppScope.of(context);
  final Set<String> _busy = {};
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
    if (!_busy.add(incident.id)) return;
    setState(() {});
    try {
      await _scope.siteRequests.updateIncident(incident.id, status, note: note);
      AppScope.showMessage(statusWord(l10n, status));
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    } finally {
      _busy.remove(incident.id);
      if (mounted) setState(() {});
    }
  }

  Widget? _actions(AppLocalizations l10n, SafetyIncident incident) {
    if (!_actionable.contains(incident.status)) return null;
    final busy = _busy.contains(incident.id);
    return Row(
      children: [
        if (incident.status == 'open') ...[
          Expanded(
            child: OutlinedButton.icon(
              onPressed: busy ? null : () => _update(incident, 'acknowledged'),
              icon: const Icon(Icons.visibility_outlined),
              label: Text(l10n.acknowledge),
            ),
          ),
          const SizedBox(width: 12),
        ],
        Expanded(
          child: FilledButton.icon(
            onPressed: busy ? null : () => _update(incident, 'resolved'),
            icon: busy
                ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.task_alt),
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
      emptyText: l10n.noIncidentsToReview,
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

/// Reports a safety hazard or incident with up to three stamped photos, which upload with it. An
/// unsent report is kept as a draft, also across Android closing the app while the camera is open.
class ReportIncidentScreen extends StatefulWidget {
  const ReportIncidentScreen({super.key});

  @override
  State<ReportIncidentScreen> createState() => _ReportIncidentScreenState();
}

class _ReportIncidentScreenState extends State<ReportIncidentScreen> {
  static const _slot = 'incident';
  static const _cameraPurpose = 'incident';

  late final AppScope _scope = AppScope.of(context);
  late final String _userId = _scope.session.user!.id;
  final _drafts = FormDrafts();
  final _formKey = GlobalKey<FormState>();
  final _description = TextEditingController();
  final List<DraftPhoto> _photos = [];
  final Set<String> _locating = {};
  final Map<String, Future<void>> _locateJobs = {};
  late final AppLifecycleListener _lifecycle;
  String _category = 'hazard';
  String _severity = 'medium';
  DateTime _occurredAt = DateTime.now();
  List<ProjectRef> _projects = const [];
  String? _projectId;
  AttendanceLocation? _location;
  bool _locatingIncident = false;
  String? _locationError;

  /// Idempotency-Key of the report, kept with the draft so every retry reuses it.
  String _requestId = AttendanceService.newRequestId();
  int _generation = 0;
  bool _ready = false;
  bool _dirty = false;
  bool _restored = false;
  bool _closing = false;
  Timer? _saveTimer;
  String? _step;
  String? _error;

  @override
  void initState() {
    super.initState();
    _lifecycle = AppLifecycleListener(onHide: _flushDraft);
    WidgetsBinding.instance.addPostFrameCallback((_) => _start());
  }

  @override
  void dispose() {
    _saveTimer?.cancel();
    if (_ready && _dirty && !_closing) unawaited(_drafts.save(_userId, _slot, _draftJson()));
    _lifecycle.dispose();
    _description.dispose();
    super.dispose();
  }

  Future<void> _start() async {
    final draft = await _drafts.load(_userId, _slot);
    if (draft != null) {
      final photos = await _drafts.photosFromJson(_userId, draft['photos']);
      if (!mounted) return;
      final location = draft['location'];
      setState(() {
        _generation++;
        _restored = true;
        _dirty = true;
        _description.text = (draft['description'] ?? '').toString();
        _category = incidentCategories.contains(draft['category']) ? draft['category'] as String : _category;
        _severity = incidentSeverities.contains(draft['severity']) ? draft['severity'] as String : _severity;
        _occurredAt = DateTime.tryParse('${draft['occurredAt']}')?.toLocal() ?? _occurredAt;
        _projectId = draft['projectId'] as String?;
        _location = location is Map<String, dynamic> ? AttendanceLocation.fromJson(location) : null;
        _requestId = (draft['requestId'] as String?) ?? _requestId;
        _photos.addAll(photos);
      });
    }
    await _recoverCameraPhoto();
    if (!mounted) return;
    setState(() => _ready = true);
    final uploads = _scope.reports.photoUploads;
    await uploads.loadFor(_userId);
    unawaited(uploads.sync());
    if (_location == null) unawaited(_locate());
    await _loadProjects();
  }

  Future<void> _recoverCameraPhoto() async {
    final recovery = _scope.cameraRecovery;
    final recovered = recovery.claim(_cameraPurpose);
    if (recovered == null || recovered.context['user'] != _userId) return;
    final photo = recovered.photo;
    if (photo != null && _photos.length < maxIncidentPhotos) await _keepPhoto(photo, await photo.lastModified());
    await recovery.forget();
  }

  /// The project is optional: without the list the report goes without one.
  Future<void> _loadProjects() async {
    try {
      final projects = await _scope.reports.myProjects();
      if (!mounted) return;
      setState(() {
        _projects = projects;
        if (_projectId != null && !projects.any((p) => p.id == _projectId)) _projectId = null;
      });
    } on Exception catch (e) {
      if (kDebugMode) debugPrint('Projects not loaded for the safety report: $e');
    }
  }

  Map<String, dynamic> _draftJson() => {
        'description': _description.text,
        'category': _category,
        'severity': _severity,
        'occurredAt': _occurredAt.toUtc().toIso8601String(),
        'projectId': ?_projectId,
        'location': ?_location?.toRequestJson(),
        'requestId': _requestId,
        'photos': [for (final p in _photos) FormDrafts.photoToJson(p)],
      };

  void _changed() {
    _dirty = true;
    _saveTimer?.cancel();
    _saveTimer = Timer(const Duration(milliseconds: 600), _flushDraft);
  }

  void _flushDraft() {
    if (_dirty) unawaited(_saveDraft());
  }

  Future<void> _saveDraft() async {
    if (!_ready || _closing) return;
    _saveTimer?.cancel();
    await _drafts.save(_userId, _slot, _draftJson());
  }

  Future<void> _discardRestored() async {
    await _drafts.clear(_userId, _slot, List.of(_photos));
    if (!mounted) return;
    setState(() {
      _generation++;
      _photos.clear();
      _description.clear();
      _category = 'hazard';
      _severity = 'medium';
      _occurredAt = DateTime.now();
      _projectId = null;
      _requestId = AttendanceService.newRequestId();
      _restored = false;
      _dirty = false;
    });
  }

  Future<void> _locate() async {
    final l10n = context.l10n;
    setState(() {
      _locatingIncident = true;
      _locationError = null;
    });
    try {
      final location = await _scope.location.capture();
      if (mounted) setState(() => _location = location);
      _changed();
    } on Exception catch (e) {
      if (mounted) setState(() => _locationError = describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _locatingIncident = false);
    }
  }

  Future<void> _pickWhen() async {
    final now = DateTime.now();
    final day = await showDatePicker(
      context: context,
      initialDate: _occurredAt.isBefore(now.subtract(const Duration(days: 30))) ? now : _occurredAt,
      firstDate: now.subtract(const Duration(days: 30)),
      lastDate: now,
    );
    if (day == null || !mounted) return;
    final time = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(_occurredAt));
    if (time == null) return;
    final picked = DateTime(day.year, day.month, day.day, time.hour, time.minute);
    setState(() => _occurredAt = picked.isAfter(now) ? now : picked);
    _changed();
  }

  Future<void> _takePhoto() async {
    if (_photos.length >= maxIncidentPhotos) return;
    final l10n = context.l10n;
    final recovery = _scope.cameraRecovery;
    await _saveDraft();
    await recovery.remember(_cameraPurpose, {'user': _userId});
    try {
      final shot = await openSiteCamera();
      if (shot != null) await _keepPhoto(shot, DateTime.now());
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    } finally {
      await recovery.forget();
    }
  }

  Future<void> _keepPhoto(XFile shot, DateTime takenAt) async {
    final photo = await _drafts.keepPhoto(_userId, shot.path, takenAt);
    if (!mounted) return;
    setState(() => _photos.add(photo));
    _dirty = true;
    await _saveDraft();
    if (DateTime.now().difference(takenAt) < const Duration(minutes: 15)) _locatePhoto(photo);
  }

  /// Where the photo was taken; without a fix the photo stays and the stamp says so.
  void _locatePhoto(DraftPhoto photo) {
    final l10n = context.l10n;
    final path = photo.file.path;
    setState(() => _locating.add(path));
    Future<void> job() async {
      AttendanceLocation? location;
      try {
        location = await _scope.location.capture();
      } on Exception catch (e) {
        if (kDebugMode) debugPrint('No GPS fix for the photo: $e');
        AppScope.showMessage(l10n.photoSavedWithoutLocation);
      }
      if (!mounted) return;
      setState(() {
        _locating.remove(path);
        final index = _photos.indexWhere((p) => p.file.path == path);
        if (index >= 0 && location != null) _photos[index] = _photos[index].withLocation(location);
      });
      _changed();
    }

    _locateJobs[path] = job().whenComplete(() => _locateJobs.remove(path));
  }

  void _removePhoto(DraftPhoto photo) {
    setState(() => _photos.remove(photo));
    unawaited(_drafts.discardPhoto(photo));
    _changed();
  }

  Future<void> _submit() async {
    final l10n = context.l10n;
    if (!_formKey.currentState!.validate()) return;
    setState(() => _error = null);
    try {
      if (_locateJobs.isNotEmpty) {
        setState(() => _step = l10n.stepGps);
        await Future.wait(_locateJobs.values.toList());
      }
      setState(() => _step = l10n.stepSubmitting);
      final occurredAt = _occurredAt;
      final incident = await _scope.siteRequests.reportIncident(
        category: _category,
        severity: _severity,
        description: _description.text.trim(),
        occurredAt: occurredAt,
        projectId: _projectId,
        location: _location,
        requestId: _requestId,
      );

      final shares = <File>[];
      GeoStampDetails? shareDetails;
      if (_photos.isNotEmpty) {
        setState(() => _step = l10n.stepStamping);
        final projectName = _projects.where((p) => p.id == _projectId).map((p) => p.name).firstOrNull;
        final queue = _scope.reports.photoUploads;
        for (final photo in List.of(_photos)) {
          final details = GeoStampDetails(
            kind: StampKind.safety,
            personName: _scope.session.user!.name,
            at: photo.takenAt,
            location: photo.location,
            extraStampLines: ['OCCURRED: ${GeoStampDetails.formatStampTime(occurredAt)}'],
            extraCaption: [
              '${incident.severity.toUpperCase()} - ${incident.category.replaceAll('_', ' ')}',
              if (projectName != null) 'Project: $projectName',
              incident.description,
            ],
          );
          final original = await photo.file.readAsBytes();
          final upload = await GeoStamp.renderForUpload(original, details);
          shares.add(await GeoStamp.renderToFile(original, details));
          shareDetails ??= details;
          await queue.add(
            id: AttendanceService.newRequestId(),
            target: SitePhotoTarget.incident,
            recordId: incident.id,
            jpeg: upload,
            takenAt: photo.takenAt,
            location: photo.location,
          );
          // Queued: drop it from the draft so a retry (same incident, by its key) does not send it twice.
          _photos.remove(photo);
          await _drafts.discardPhoto(photo);
          await _saveDraft();
        }
      }

      _closing = true;
      await _drafts.clear(_userId, _slot, const []);
      if (shares.isNotEmpty) unawaited(_uploadPhotos(incident.id, l10n));
      if (!mounted) return;
      if (shares.isEmpty) {
        AppScope.showMessage(l10n.safetyReportSent);
        Navigator.pop(context);
        return;
      }
      AppScope.showMessage(l10n.safetyReportSentPhotosUploading);
      await Navigator.of(context).pushReplacement(
        MaterialPageRoute<void>(
          builder: (_) => StampedPhotoScreen(
            photo: shares.first,
            morePhotos: shares.sublist(1),
            details: shareDetails!,
            title: l10n.safetyReportSent,
            prompt: l10n.sharePromptReport,
          ),
        ),
      );
    } on Exception catch (e) {
      if (mounted) setState(() => _error = describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _step = null);
    }
  }

  Future<void> _uploadPhotos(String incidentId, AppLocalizations l10n) async {
    final queue = _scope.reports.photoUploads;
    try {
      await queue.sync(force: true);
      if (queue.forRecord(incidentId).isNotEmpty) AppScope.showMessage(l10n.photosUploadFailed);
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    }
  }

  Future<void> _onPop(bool didPop, Object? result) async {
    if (didPop) return;
    final keep = await askKeepDraft(context);
    if (keep == null || !mounted) return;
    if (keep) {
      await _saveDraft();
    } else {
      await _drafts.clear(_userId, _slot, List.of(_photos));
    }
    _closing = true;
    if (mounted) Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final heading = theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700);
    return PopScope(
      canPop: !_dirty || _closing,
      onPopInvokedWithResult: _onPop,
      child: Scaffold(
        appBar: AppBar(title: Text(l10n.reportIssue)),
        body: Stack(
          children: [
            Form(
              key: _formKey,
              onChanged: _changed,
              child: ListView(
                key: ValueKey(_generation),
                padding: const EdgeInsets.all(16),
                children: [
                  if (_restored) DraftRestoredBanner(onDiscard: _discardRestored),
                  Text(l10n.whatHappened, style: heading),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final c in incidentCategories)
                        ChoiceChip(
                          label: Text(categoryWord(l10n, c)),
                          selected: _category == c,
                          onSelected: (_) {
                            setState(() => _category = c);
                            _changed();
                          },
                        ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  Text(l10n.severity, style: heading),
                  const SizedBox(height: 8),
                  SegmentedButton<String>(
                    segments: [
                      for (final s in incidentSeverities) ButtonSegment(value: s, label: Text(severityWord(l10n, s))),
                    ],
                    selected: {_severity},
                    onSelectionChanged: (s) {
                      setState(() => _severity = s.first);
                      _changed();
                    },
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
                  if (_projects.isNotEmpty) ...[
                    DropdownButtonFormField<String>(
                      initialValue: _projectId,
                      isExpanded: true,
                      decoration: InputDecoration(labelText: l10n.projectOptional),
                      items: [for (final p in _projects) DropdownMenuItem(value: p.id, child: Text(p.name))],
                      onChanged: (v) => setState(() => _projectId = v),
                    ),
                    const SizedBox(height: 12),
                  ],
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
                          leading: _locatingIncident
                              ? const SizedBox.square(dimension: 24, child: CircularProgressIndicator(strokeWidth: 2.5))
                              : Icon(_location == null ? Icons.location_off_outlined : Icons.place_outlined,
                                  color: _location == null ? theme.colorScheme.error : AppTheme.present),
                          title: Text(l10n.whereLabel),
                          subtitle: Text(
                            _locatingIncident
                                ? l10n.stepGps
                                : _location == null
                                    ? (_locationError ?? l10n.locNoFix)
                                    : (_location!.address ?? _location!.coordinates),
                          ),
                          trailing: _locatingIncident
                              ? null
                              : IconButton(onPressed: _locate, icon: const Icon(Icons.my_location)),
                        ),
                      ],
                    ),
                  ),
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(l10n.addPhotoOptional, style: heading),
                          const SizedBox(height: 4),
                          Text(
                            l10n.photoSharedNotUploaded,
                            style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
                          ),
                          const SizedBox(height: 10),
                          DraftPhotoStrip(
                            photos: _photos,
                            locating: _locating,
                            max: maxIncidentPhotos,
                            onAdd: _step == null ? _takePhoto : null,
                            onRemove: _step == null ? _removePhoto : null,
                          ),
                        ],
                      ),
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
                    onPressed: _step == null && _ready ? _submit : null,
                  ),
                  const SizedBox(height: 24),
                ],
              ),
            ),
            if (_step != null) ProgressOverlay(message: _step!),
          ],
        ),
      ),
    );
  }
}
