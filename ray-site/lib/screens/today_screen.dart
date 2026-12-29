import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart' show DateFormat;
import 'package:shared_preferences/shared_preferences.dart';

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/attendance_record.dart';
import '../models/site_records.dart';
import '../services/attendance_service.dart';
import '../services/geo_stamp.dart';
import '../services/location_service.dart';
import '../services/offline_queue.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';
import '../widgets/ui.dart';
import 'announcements_screen.dart';
import 'apply_leave_screen.dart';
import 'daily_report_screen.dart';
import 'incidents_screen.dart';
import 'material_requests_screen.dart';
import 'request_screen.dart';
import 'stamped_photo_screen.dart';

class TodayScreen extends StatefulWidget {
  const TodayScreen({super.key, required this.onSyncRequested});

  /// Sends queued offline entries (owned by the shell so it also runs on app resume).
  final Future<void> Function() onSyncRequested;

  @override
  State<TodayScreen> createState() => _TodayScreenState();
}

class _TodayScreenState extends State<TodayScreen> {
  static const _cameraPurpose = 'attendance';

  /// Longest shift a check-out may close: a night shift's check-in stays open past midnight.
  static const _maxShift = Duration(hours: 16);

  /// Extra site photos per day; the server refuses more.
  static const _maxSitePhotos = 10;

  late final AppScope _scope = AppScope.of(context);
  MyAttendance? _data;
  Object? _error;
  bool _loading = true;

  /// The open check-in/out as last seen from the server, kept on the phone so that an offline
  /// restart still shows it and still offers check-out.
  ({DateTime checkIn, DateTime? checkOut, DateTime savedAt})? _cached;

  /// Project the next check-in is booked to; null books it as office attendance.
  ({String id, String name, String code})? _project;
  List<({String id, String name, String code})>? _projects;

  /// Non-null while a check-in/out is running; shown in the blocking progress overlay.
  String? _step;

  @override
  void initState() {
    super.initState();
    _scope.attendance.revision.addListener(_load);
    _scope.offlineQueue.addListener(_onQueueChanged);
    // Reminder switches and language live in Settings; re-apply so changes take effect at once.
    _scope.settings.addListener(_reconcileReminders);
    _scope.siteRequests.revision.addListener(_loadAnnouncement);
    _load();
    _loadAnnouncement();
    _restoreCached();
    _loadProjects();
    WidgetsBinding.instance.addPostFrameCallback((_) => _recoverInterruptedMark());
  }

  Announcement? _announcement;

  /// The newest announcement for this person, if it is from the last two weeks.
  Future<void> _loadAnnouncement() async {
    try {
      final result = await _scope.siteRequests.announcements();
      final latest = result.page.items.isEmpty ? null : result.page.items.first;
      final recent = latest != null && DateTime.now().difference(latest.createdAt).inDays <= 14;
      if (mounted) setState(() => _announcement = recent ? latest : null);
    } on Exception {
      // Announcements are extra on this screen; the full list reports connection problems.
    }
  }

  void _open(Widget screen) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => screen));

  Future<void> _applyLeave() async {
    final l10n = context.l10n;
    try {
      final mine = await _scope.leaves.mine();
      if (!mounted) return;
      final sent = await Navigator.of(context).push<bool>(
        MaterialPageRoute(builder: (_) => ApplyLeaveScreen(myLeaves: mine)),
      );
      if (sent == true) AppScope.showMessage(l10n.leaveSubmitted);
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    }
  }

  @override
  void dispose() {
    _scope.attendance.revision.removeListener(_load);
    _scope.offlineQueue.removeListener(_onQueueChanged);
    _scope.settings.removeListener(_reconcileReminders);
    _scope.siteRequests.revision.removeListener(_loadAnnouncement);
    super.dispose();
  }

  void _onQueueChanged() {
    if (mounted) setState(() {});
  }

  Future<void> _refresh() async {
    await widget.onSyncRequested();
    await _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      // A day either side covers a device date that differs from the server's attendance day.
      final now = DateTime.now();
      final data = await _scope.attendance.mine(
        now.subtract(const Duration(days: 1)),
        now.add(const Duration(days: 1)),
      );
      if (!mounted) return;
      setState(() => _data = data);
      unawaited(_saveCached(data));
      await _reconcileReminders();
    } on Object catch (e) {
      // Object, not Exception: a reply the models cannot read must stop the spinner too
      if (mounted) setState(() => _error = e);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  String get _userKey => _scope.session.user!.id;

  /// Today's record, or a shift still open from before midnight.
  AttendanceRecord? _openRecord(MyAttendance data) {
    final today = data.todayRecord;
    if (today != null) return today;
    final since = DateTime.now().subtract(_maxShift);
    for (final record in data.records) {
      if (!record.isCheckedOut && record.checkIn.isAfter(since)) return record;
    }
    return null;
  }

  Future<void> _restoreCached() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString('ray_site.today.$_userKey');
    if (raw == null) return;
    try {
      final json = jsonDecode(raw) as Map<String, dynamic>;
      final checkIn = DateTime.parse(json['checkIn'] as String).toLocal();
      final checkOut = json['checkOut'] == null ? null : DateTime.parse(json['checkOut'] as String).toLocal();
      final savedAt = DateTime.parse(json['savedAt'] as String).toLocal();
      final now = DateTime.now();
      final current = DateUtils.isSameDay(checkIn, now) || (checkOut == null && now.difference(checkIn) < _maxShift);
      if (current && mounted) setState(() => _cached = (checkIn: checkIn, checkOut: checkOut, savedAt: savedAt));
    } on Object {
      await prefs.remove('ray_site.today.$_userKey');
    }
  }

  Future<void> _saveCached(MyAttendance data) async {
    final prefs = await SharedPreferences.getInstance();
    final record = _openRecord(data);
    if (record == null) {
      await prefs.remove('ray_site.today.$_userKey');
      return;
    }
    await prefs.setString(
      'ray_site.today.$_userKey',
      jsonEncode({
        'checkIn': record.checkIn.toUtc().toIso8601String(),
        'checkOut': record.checkOut?.toUtc().toIso8601String(),
        'savedAt': DateTime.now().toUtc().toIso8601String(),
      }),
    );
  }

  Future<void> _loadProjects() async {
    try {
      final projects = await _scope.attendance.projects();
      final prefs = await SharedPreferences.getInstance();
      final lastId = prefs.getString('ray_site.last_project.$_userKey');
      ({String id, String name, String code})? remembered;
      for (final project in projects) {
        if (project.id == lastId) remembered = project;
      }
      if (!mounted) return;
      setState(() {
        _projects = projects;
        _project = remembered ?? (projects.length == 1 ? projects.first : null);
      });
    } on Object {
      // A project is optional on a check-in; the chooser tries again when opened.
    }
  }

  Future<void> _chooseProject() async {
    final l10n = context.l10n;
    if (_projects == null) {
      await _loadProjects();
      if (!mounted) return;
      if (_projects == null) {
        AppScope.showMessage(l10n.projectsUnavailable);
        return;
      }
    }
    final projects = _projects!;
    // '' picks office attendance; null means the sheet was dismissed.
    final picked = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (context) => SafeArea(
        child: ListView(
          shrinkWrap: true,
          children: [
            ListTile(title: Text(l10n.chooseProject, style: Theme.of(context).textTheme.titleMedium)),
            ListTile(
              leading: const Icon(Icons.business_outlined),
              title: Text(l10n.officeNoProject),
              selected: _project == null,
              onTap: () => Navigator.pop(context, ''),
            ),
            for (final project in projects)
              ListTile(
                leading: const Icon(Icons.apartment_outlined),
                title: Text(project.name),
                subtitle: project.code.isEmpty ? null : Text(project.code),
                selected: _project?.id == project.id,
                onTap: () => Navigator.pop(context, project.id),
              ),
          ],
        ),
      ),
    );
    if (picked == null || !mounted) return;
    ({String id, String name, String code})? chosen;
    for (final project in projects) {
      if (project.id == picked) chosen = project;
    }
    setState(() => _project = chosen);
    final prefs = await SharedPreferences.getInstance();
    if (chosen == null) {
      await prefs.remove('ray_site.last_project.$_userKey');
    } else {
      await prefs.setString('ray_site.last_project.$_userKey', chosen.id);
    }
  }

  // Today's state merges the server record with marks still waiting in the offline queue.
  Iterable<QueuedMark> get _queuedToday => _scope.offlineQueue.unsentMarks.where((m) => m.isOn(DateTime.now()));

  QueuedMark? _queued(MarkKind kind) {
    for (final mark in _queuedToday) {
      if (mark.kind == kind) return mark;
    }
    return null;
  }

  AttendanceRecord? get _record => _data == null ? null : _openRecord(_data!);

  DateTime? get _checkInTime =>
      _record?.checkIn ?? (_data == null ? _cached?.checkIn : null) ?? _queued(MarkKind.checkIn)?.capturedAt;

  bool get _checkedOut =>
      _record?.isCheckedOut == true ||
      (_data == null && _cached?.checkOut != null) ||
      _queued(MarkKind.checkOut) != null;

  /// Keeps scheduled reminders in line with today's state; safe to run repeatedly.
  Future<void> _reconcileReminders() async {
    if (!mounted) return;
    final l10n = context.l10n;
    final settings = _scope.settings;
    final reminders = _scope.reminders;
    final checkIn = _checkInTime;
    if (settings.checkoutReminder && checkIn != null && !_checkedOut) {
      await reminders.scheduleCheckout(
        checkIn: checkIn,
        title: l10n.reminderCheckoutTitle,
        body: l10n.reminderCheckoutBody,
      );
    } else {
      await reminders.cancelCheckout();
    }
    if (settings.checkinReminder) {
      await reminders.scheduleDailyCheckIn(
        minuteOfDay: settings.checkinMinuteOfDay,
        skipToday: checkIn != null,
        title: l10n.reminderCheckinTitle,
        body: l10n.reminderCheckinBody,
      );
    } else {
      await reminders.cancelDailyCheckIn();
    }
  }

  void _setStep(String step) {
    if (mounted) setState(() => _step = step);
  }

  Future<void> _mark(MarkKind kind) async {
    final camera = await _pickCamera();
    if (camera == null || !mounted) return;
    final l10n = context.l10n;
    await _run(() async {
      _setStep(l10n.stepGps);
      final location = await _scope.location.capture();
      // One key for this mark and its photo, reused by every retry, so a mark the server saved
      // before the reply was lost is not sent twice.
      final mark = QueuedMark(
        id: AttendanceService.newRequestId(),
        kind: kind,
        capturedAt: DateTime.now(),
        location: location,
        projectId: kind == MarkKind.checkIn ? _project?.id : null,
      );
      // If Android closes the app while the camera is open, the next launch finishes this mark.
      await _scope.cameraRecovery.remember(_cameraPurpose, {'mark': mark.toJson(), 'camera': camera.name});
      await _photoAndFinish(mark, camera);
    });
  }

  /// Runs a check-in/out step under the progress overlay with the screen's error handling.
  Future<void> _run(Future<void> Function() body) async {
    final l10n = context.l10n;
    try {
      await body();
    } on LocationFailure catch (e) {
      if (mounted) {
        setState(() => _step = null);
        await _showLocationProblem(e);
      }
    } on Object catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _step = null);
    }
  }

  Future<void> _photoAndFinish(QueuedMark mark, CameraDevice camera) async {
    final l10n = context.l10n;
    _setStep(l10n.stepCamera);
    final shot = await ImagePicker().pickImage(
      source: ImageSource.camera,
      preferredCameraDevice: camera,
      maxWidth: 1600,
      maxHeight: 1600,
      imageQuality: 90,
      requestFullMetadata: false,
    );
    if (shot == null) {
      await _scope.cameraRecovery.forget();
      AppScope.showMessage(l10n.photoRequired);
      return;
    }
    await _finishMark(mark, shot);
  }

  /// Sends [mark] (or queues it), then stamps [shot] and queues the photo to upload with the mark.
  Future<void> _finishMark(QueuedMark mark, XFile shot) async {
    final l10n = context.l10n;
    final user = _scope.session.user!;
    final kind = mark.kind;
    _setStep(kind == MarkKind.checkIn ? l10n.stepCheckingIn : l10n.stepCheckingOut);

    DateTime at;
    var offline = false;
    Future<void> queue() async {
      await _scope.offlineQueue.add(mark);
      at = mark.capturedAt;
      offline = true;
      AppScope.showMessage(l10n.savedOffline);
    }

    // Marks already waiting go first, so a check-out never reaches the server before its check-in.
    if (_scope.offlineQueue.unsentMarks.isNotEmpty) {
      at = mark.capturedAt;
      await queue();
    } else {
      try {
        final record = await _scope.attendance.mark(kind, mark.location, requestId: mark.id, projectId: mark.projectId);
        at = kind == MarkKind.checkIn ? record.checkIn : record.checkOut!;
      } on Object catch (e) {
        if (!isTransientFailure(e)) {
          // Refused (e.g. already checked in): nothing left to finish after a restart.
          await _scope.cameraRecovery.forget();
          rethrow;
        }
        at = mark.capturedAt;
        await queue();
      }
    }
    // The mark is on the server or in the queue now, so a restart can no longer lose it.
    await _scope.cameraRecovery.forget();

    if (kind == MarkKind.checkIn && _scope.settings.checkoutReminder) {
      await _scope.reminders.requestPermission();
    }
    await _reconcileReminders();

    _setStep(l10n.stepStamping);
    final details = GeoStampDetails(
      kind: kind == MarkKind.checkIn ? StampKind.checkIn : StampKind.checkOut,
      personName: user.name,
      at: at,
      location: mark.location,
      offline: offline,
    );
    final original = await shot.readAsBytes();
    final photo = await GeoStamp.renderToFile(original, details);
    // A smaller copy goes to the ERP with this mark. It goes through the queue so it survives a
    // lost connection or an app restart; the WhatsApp share stays an extra.
    await _scope.offlineQueue.addPhoto(
      mark,
      await GeoStamp.renderForUpload(original, details),
      extension: 'jpg',
    );
    unawaited(widget.onSyncRequested());

    if (!mounted) return;
    setState(() => _step = null);
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => StampedPhotoScreen(
          photo: photo,
          details: details,
          title: kind == MarkKind.checkIn ? l10n.checkedInTitle : l10n.checkedOutTitle,
          prompt: l10n.sharePromptAttendance,
          onAddMore: () async {
            try {
              await _takeSitePhotos(
                markId: mark.id,
                markKind: mark.kind,
                stamp: details.kind,
                location: mark.location,
                offline: details.offline,
              );
            } on Object catch (e) {
              AppScope.showMessage(describeError(l10n, e));
            }
          },
        ),
      ),
    );
  }

  /// The check-in/out new site photos belong to: the latest one of the open day that this app sent.
  /// Null when there is none, e.g. a day someone marked from the office.
  ({String id, MarkKind kind})? get _photoMark {
    for (final kind in [MarkKind.checkOut, MarkKind.checkIn]) {
      final queued = _queued(kind);
      if (queued != null && !queued.needsAction) return (id: queued.id, kind: kind);
      final sent = kind == MarkKind.checkOut ? _record?.checkOutRequestId : _record?.checkInRequestId;
      if (sent != null) return (id: sent, kind: kind);
    }
    return null;
  }

  /// Extra photos of the day [markId] belongs to: on the server plus still waiting to upload.
  int _sitePhotoCount(String markId) {
    final record = _record;
    final marks = {
      markId,
      for (final kind in MarkKind.values) ?_queued(kind)?.id,
      ?record?.checkInRequestId,
      ?record?.checkOutRequestId,
    };
    final uploaded = record?.sitePhotos.map((photo) => photo.id).toSet() ?? const <String>{};
    final waiting = _scope.offlineQueue.items.where((m) => marks.contains(m.extraOf) && !uploaded.contains(m.id));
    return uploaded.length + waiting.length;
  }

  /// Opens the camera again after every photo until the user closes it or the day is full. Each
  /// photo is stamped and queued to upload with the check-in/out [markId].
  Future<void> _takeSitePhotos({
    required String markId,
    required MarkKind markKind,
    required StampKind stamp,
    required AttendanceLocation location,
    required bool offline,
  }) async {
    final l10n = context.l10n;
    final personName = _scope.session.user!.name;
    var added = 0;
    try {
      while (true) {
        if (_sitePhotoCount(markId) >= _maxSitePhotos) {
          AppScope.showMessage(l10n.sitePhotoLimit(_maxSitePhotos));
          return;
        }
        final shot = await ImagePicker().pickImage(
          source: ImageSource.camera,
          maxWidth: 1600,
          maxHeight: 1600,
          imageQuality: 90,
          requestFullMetadata: false,
        );
        if (shot == null) break;
        final details = GeoStampDetails(
          kind: stamp,
          personName: personName,
          at: DateTime.now(),
          location: location,
          offline: offline,
        );
        final bytes = await GeoStamp.renderForUpload(await shot.readAsBytes(), details);
        await _scope.offlineQueue.addExtraPhoto(
          QueuedMark(id: markId, kind: markKind, capturedAt: details.at, location: location),
          bytes,
        );
        added++;
        if (!mounted) break;
      }
      if (added > 0) AppScope.showMessage(l10n.extraPhotosAdded(added));
    } finally {
      if (added > 0) unawaited(widget.onSyncRequested());
    }
  }

  Future<void> _addSitePhotos() async {
    final mark = _photoMark;
    if (mark == null) return;
    await _run(() async {
      _setStep(context.l10n.stepGps);
      final location = await _scope.location.capture();
      if (!mounted) return;
      _setStep(context.l10n.stepCamera);
      await _takeSitePhotos(
        markId: mark.id,
        markKind: mark.kind,
        stamp: StampKind.sitePhoto,
        location: location,
        offline: _data == null,
      );
    });
  }

  /// Finishes a check-in/out that Android interrupted by closing the app while the camera was open.
  Future<void> _recoverInterruptedMark() async {
    final recovered = _scope.cameraRecovery.claim(_cameraPurpose);
    if (recovered == null || !mounted) return;
    final l10n = context.l10n;
    final QueuedMark mark;
    final CameraDevice camera;
    try {
      mark = QueuedMark.fromJson(recovered.context['mark'] as Map<String, dynamic>);
      camera = CameraDevice.values.byName(recovered.context['camera'] as String);
    } on Object {
      await _scope.cameraRecovery.forget();
      return;
    }
    final photo = recovered.photo;
    if (photo != null) {
      AppScope.showMessage(l10n.recoverFinishing);
      await _run(() => _finishMark(mark, photo));
      return;
    }
    if (DateTime.now().difference(mark.capturedAt) > const Duration(minutes: 15)) {
      await _scope.cameraRecovery.forget();
      AppScope.showMessage(l10n.recoverDiscarded);
      return;
    }
    final time = formatTime(mark.capturedAt);
    if (!mounted) return;
    final retake = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        icon: const Icon(Icons.photo_camera_outlined),
        title: Text(l10n.recoverTitle),
        content: Text(mark.kind == MarkKind.checkIn ? l10n.recoverCheckInBody(time) : l10n.recoverCheckOutBody(time)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(l10n.markDiscard)),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(l10n.markTakePhoto)),
        ],
      ),
    );
    if (retake != true) {
      await _scope.cameraRecovery.forget();
      return;
    }
    await _run(() => _photoAndFinish(mark, camera));
  }

  /// Opens a manual request prefilled from marks the server refused; they leave the queue once sent.
  Future<void> _sendRefusedAsRequest(DateTime day, List<QueuedMark> marks) async {
    final l10n = context.l10n;
    QueuedMark? checkIn;
    QueuedMark? checkOut;
    for (final mark in marks) {
      if (mark.kind == MarkKind.checkIn) checkIn ??= mark;
      if (mark.kind == MarkKind.checkOut) checkOut ??= mark;
    }
    final sent = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => RequestScreen(
          day: day,
          checkIn: checkIn?.capturedAt,
          checkOut: checkOut?.capturedAt,
          notes: l10n.refusedRequestNote,
          projectId: checkIn?.projectId,
        ),
      ),
    );
    if (sent != true) return;
    await _scope.offlineQueue.dismiss(marks.map((m) => m.id));
    AppScope.showMessage(l10n.requestSent);
  }

  Future<void> _discardRefused(List<QueuedMark> marks) async {
    final l10n = context.l10n;
    final discard = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.discardMarksTitle),
        content: Text(l10n.discardMarksBody),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(l10n.cancel)),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(l10n.markDiscard)),
        ],
      ),
    );
    if (discard == true) await _scope.offlineQueue.dismiss(marks.map((m) => m.id));
  }

  Future<CameraDevice?> _pickCamera() {
    final l10n = context.l10n;
    return showModalBottomSheet<CameraDevice>(
      context: context,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(title: Text(l10n.addPhotoProof), subtitle: Text(l10n.photoProofHint)),
            ListTile(
              leading: const Icon(Icons.photo_camera_outlined),
              title: Text(l10n.photoOfSite),
              onTap: () => Navigator.pop(context, CameraDevice.rear),
            ),
            ListTile(
              leading: const Icon(Icons.face_outlined),
              title: Text(l10n.selfie),
              onTap: () => Navigator.pop(context, CameraDevice.front),
            ),
            const SizedBox(height: 8),
          ],
        ),
      ),
    );
  }

  Future<void> _showLocationProblem(LocationFailure failure) async {
    final l10n = context.l10n;
    // Indoors or underground GPS may never get precise enough; a check-in can still go to the
    // approver as a manual request instead.
    final weakSignal = failure.problem == LocationProblem.noFix || failure.problem == LocationProblem.tooCoarse;
    final offerRequest = weakSignal && _checkInTime == null;
    final choice = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        icon: const Icon(Icons.location_off_outlined),
        title: Text(l10n.locationNeeded),
        content: Text(locationMessage(l10n, failure)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: Text(l10n.close)),
          if (offerRequest)
            TextButton(onPressed: () => Navigator.pop(context, 'request'), child: Text(l10n.locSendRequestInstead)),
          if (failure.fix != LocationFix.none)
            FilledButton(onPressed: () => Navigator.pop(context, 'settings'), child: Text(l10n.openSettings)),
        ],
      ),
    );
    if (choice == 'settings') await _scope.location.openFix(failure.fix);
    if (choice == 'request' && mounted) {
      final now = DateTime.now();
      final sent = await Navigator.of(context).push<bool>(
        MaterialPageRoute(
          builder: (_) => RequestScreen(day: now, checkIn: now, notes: l10n.locRequestNote, projectId: _project?.id),
        ),
      );
      if (sent == true) AppScope.showMessage(l10n.requestSent);
    }
  }

  String _greeting(AppLocalizations l10n, String name) {
    final hour = DateTime.now().hour;
    if (hour < 12) return l10n.goodMorning(name);
    if (hour < 17) return l10n.goodAfternoon(name);
    return l10n.goodEvening(name);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final l10n = context.l10n;
    final user = _scope.session.user!;
    final muted = theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant);
    final pendingMarks = _scope.offlineQueue.unsentMarks.length;
    final pendingPhotos = _scope.offlineQueue.photosOnly.length;

    return Stack(
      children: [
        RefreshIndicator(
          onRefresh: _refresh,
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.all(16),
            children: [
              Text(_greeting(l10n, user.firstName), style: theme.textTheme.headlineSmall),
              Text(DateFormat.yMMMMEEEEd().format(DateTime.now()), style: muted),
              const SizedBox(height: 16),
              if (pendingMarks > 0 || pendingPhotos > 0) ...[
                Card(
                  color: theme.colorScheme.secondaryContainer,
                  child: ListTile(
                    leading: const Icon(Icons.cloud_upload_outlined),
                    title: Text(pendingMarks > 0 ? l10n.pendingSync(pendingMarks) : l10n.pendingPhotos(pendingPhotos)),
                    trailing: TextButton(onPressed: _refresh, child: Text(l10n.syncNow)),
                  ),
                ),
                const SizedBox(height: 12),
              ],
              if (_scope.offlineQueue.needsAction.isNotEmpty) ...[
                _refusedCard(theme, l10n, _scope.offlineQueue.needsAction.toList()),
                const SizedBox(height: 12),
              ],
              Card(child: Padding(padding: const EdgeInsets.all(16), child: _statusBody(theme, l10n))),
              SectionHeader(l10n.quickActions),
              GridView(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                  // Four across only where the labels fit; tiles grow with the phone's text size.
                  crossAxisCount: MediaQuery.sizeOf(context).width >= 520 ? 4 : 2,
                  mainAxisSpacing: 8,
                  crossAxisSpacing: 8,
                  mainAxisExtent: 84 + 40 * MediaQuery.textScalerOf(context).scale(1),
                ),
                children: [
                  QuickAction(
                    icon: Icons.assignment_outlined,
                    label: l10n.actionSiteReport,
                    onTap: () => _open(const DailyReportScreen()),
                  ),
                  QuickAction(
                    icon: Icons.inventory_2_outlined,
                    label: l10n.actionMaterials,
                    color: AppTheme.halfDay,
                    onTap: () => _open(const NewMaterialRequestScreen()),
                  ),
                  QuickAction(
                    icon: Icons.health_and_safety_outlined,
                    label: l10n.actionSafety,
                    color: AppTheme.absent,
                    onTap: () => _open(const ReportIncidentScreen()),
                  ),
                  QuickAction(
                    icon: Icons.beach_access_outlined,
                    label: l10n.actionLeave,
                    color: AppTheme.leave,
                    onTap: _applyLeave,
                  ),
                ],
              ),
              if (_announcement != null) ...[
                SectionHeader(
                  l10n.latestAnnouncement,
                  trailing: TextButton(
                    onPressed: () => _open(const AnnouncementsScreen()),
                    child: Text(l10n.seeAll),
                  ),
                ),
                AnnouncementCard(item: _announcement!),
              ],
              const SizedBox(height: 16),
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(Icons.lock_outline, size: 18, color: theme.colorScheme.onSurfaceVariant),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      l10n.privacyNote,
                      style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        if (_step != null) ProgressOverlay(message: _step!),
      ],
    );
  }

  Widget _statusBody(ThemeData theme, AppLocalizations l10n) {
    final error = _error;
    // Without a usable reply (no network, a server error, a Wi-Fi login page) the buttons still
    // work: marks are queued and synced later.
    final offlineNow = _data == null && error != null && isTransientFailure(error);
    if (_data == null && error != null && !offlineNow) {
      return ErrorRetry(message: describeError(l10n, error), onRetry: _load);
    }
    if (_data == null && !offlineNow) {
      return const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator()));
    }

    final record = _record;
    final cached = _data == null ? _cached : null;
    final checkIn = _checkInTime;
    final muted = theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant);
    final children = <Widget>[
      if (offlineNow)
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Row(
            children: [
              Icon(Icons.cloud_off_outlined, size: 18, color: theme.colorScheme.error),
              const SizedBox(width: 8),
              Expanded(child: Text(l10n.serverUnreachable, style: theme.textTheme.bodySmall)),
            ],
          ),
        ),
      if (cached != null)
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Text(l10n.todayFromPhone(formatTime(cached.savedAt)), style: muted),
        ),
    ];

    if (checkIn == null) {
      children.addAll([
        Icon(Icons.login, size: 40, color: theme.colorScheme.primary),
        const SizedBox(height: 8),
        Text(l10n.notCheckedIn, style: theme.textTheme.titleMedium, textAlign: TextAlign.center),
        const SizedBox(height: 12),
        OutlinedButton.icon(
          onPressed: _chooseProject,
          icon: Icon(_project == null ? Icons.business_outlined : Icons.apartment_outlined),
          label: Text(
            _project == null ? l10n.officeNoProject : l10n.projectNamed(_project!.name),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ),
        const SizedBox(height: 12),
        PrimaryButton(icon: Icons.login, label: l10n.checkIn, onPressed: () => _mark(MarkKind.checkIn)),
      ]);
      return Column(children: children);
    }

    final fromYesterday = DateUtils.dateOnly(checkIn).isBefore(DateUtils.dateOnly(DateTime.now()));
    final confirmed = record != null || cached != null;
    final title = _checkedOut
        ? (confirmed && _queued(MarkKind.checkOut) == null ? l10n.doneForToday : l10n.doneForTodayOffline)
        : fromYesterday
            ? l10n.checkedInYesterdayAt(formatTime(checkIn))
            : (confirmed ? l10n.checkedInAt(formatTime(checkIn)) : l10n.checkedInOfflineAt(formatTime(checkIn)));
    children.addAll([
      Text(title, style: theme.textTheme.titleMedium),
      if (record != null) ...[const SizedBox(height: 12), RecordDetails(record: record)],
      // Check-in alone marks the day present; checking out only records the hours.
      if (!_checkedOut) ...[
        const SizedBox(height: 8),
        Text(l10n.checkOutOptionalHint, style: theme.textTheme.bodySmall),
        const SizedBox(height: 16),
        SizedBox(
          width: double.infinity,
          height: 52,
          child: OutlinedButton.icon(
            icon: const Icon(Icons.logout),
            label: Text(l10n.checkOutOptional),
            onPressed: () => _mark(MarkKind.checkOut),
          ),
        ),
      ],
      if (_photoMark case final mark?) ...[
        const SizedBox(height: 8),
        SizedBox(
          width: double.infinity,
          child: TextButton.icon(
            icon: const Icon(Icons.add_a_photo_outlined),
            label: Text(l10n.addSitePhotos(_sitePhotoCount(mark.id), _maxSitePhotos)),
            onPressed: _addSitePhotos,
          ),
        ),
      ],
      if (_loading && _data != null)
        const Padding(padding: EdgeInsets.only(top: 12), child: LinearProgressIndicator()),
    ]);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: children);
  }

  /// Marks the server refused, by day, each with the way out: a manual request or discarding it.
  Widget _refusedCard(ThemeData theme, AppLocalizations l10n, List<QueuedMark> marks) {
    final byDay = <DateTime, List<QueuedMark>>{};
    for (final mark in marks) {
      byDay.putIfAbsent(DateUtils.dateOnly(mark.capturedAt), () => []).add(mark);
    }
    final onContainer = theme.colorScheme.onErrorContainer;
    final when = DateFormat.MMMEd().add_jm();
    return Card(
      color: theme.colorScheme.errorContainer,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(Icons.report_problem_outlined, color: onContainer),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(l10n.refusedTitle, style: theme.textTheme.titleSmall?.copyWith(color: onContainer)),
                ),
              ],
            ),
            const SizedBox(height: 4),
            Text(l10n.refusedHint, style: theme.textTheme.bodySmall?.copyWith(color: onContainer)),
            for (final day in byDay.entries) ...[
              Divider(height: 24, color: onContainer.withValues(alpha: 0.2)),
              for (final mark in day.value)
                Text(
                  mark.kind == MarkKind.checkIn
                      ? l10n.refusedCheckIn(when.format(mark.capturedAt))
                      : l10n.refusedCheckOut(when.format(mark.capturedAt)),
                  style: theme.textTheme.bodyMedium?.copyWith(color: onContainer, fontWeight: FontWeight.w600),
                ),
              const SizedBox(height: 4),
              Text(day.value.first.refusedReason ?? '', style: theme.textTheme.bodySmall?.copyWith(color: onContainer)),
              const SizedBox(height: 8),
              Wrap(
                alignment: WrapAlignment.end,
                spacing: 8,
                runSpacing: 8,
                children: [
                  TextButton(onPressed: () => _discardRefused(day.value), child: Text(l10n.markDiscard)),
                  FilledButton.tonal(
                    onPressed: () => _sendRefusedAsRequest(day.key, day.value),
                    child: Text(l10n.sendAsRequest),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}
