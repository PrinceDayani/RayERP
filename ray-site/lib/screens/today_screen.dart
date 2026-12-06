import 'dart:async';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart' show DateFormat;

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
import 'stamped_photo_screen.dart';

class TodayScreen extends StatefulWidget {
  const TodayScreen({super.key, required this.onSyncRequested});

  /// Sends queued offline entries (owned by the shell so it also runs on app resume).
  final Future<void> Function() onSyncRequested;

  @override
  State<TodayScreen> createState() => _TodayScreenState();
}

class _TodayScreenState extends State<TodayScreen> {
  late final AppScope _scope = AppScope.of(context);
  MyAttendance? _data;
  Object? _error;
  bool _loading = true;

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
      await _reconcileReminders();
    } on Exception catch (e) {
      if (mounted) setState(() => _error = e);
    } finally {
      if (mounted) setState(() => _loading = false);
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

  DateTime? get _checkInTime => _data?.todayRecord?.checkIn ?? _queued(MarkKind.checkIn)?.capturedAt;

  bool get _checkedOut => _data?.todayRecord?.isCheckedOut == true || _queued(MarkKind.checkOut) != null;

  /// Keeps scheduled reminders in line with today's state; safe to run repeatedly.
  Future<void> _reconcileReminders() async {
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
    final user = _scope.session.user!;

    _setStep(l10n.stepGps);
    try {
      final location = await _scope.location.capture();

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
        AppScope.showMessage(l10n.photoRequired);
        return;
      }

      _setStep(kind == MarkKind.checkIn ? l10n.stepCheckingIn : l10n.stepCheckingOut);
      // One key for this mark and its photo, reused by every retry, so a mark the server saved
      // before the reply was lost is not sent twice.
      final mark = QueuedMark(
        id: AttendanceService.newRequestId(),
        kind: kind,
        capturedAt: DateTime.now(),
        location: location,
      );
      DateTime at;
      var offline = false;
      try {
        final record = await _scope.attendance.mark(kind, location, requestId: mark.id);
        at = kind == MarkKind.checkIn ? record.checkIn : record.checkOut!;
      } on Exception catch (e) {
        if (!isTransientFailure(e)) rethrow;
        await _scope.offlineQueue.add(mark);
        at = mark.capturedAt;
        offline = true;
        AppScope.showMessage(l10n.savedOffline);
      }

      if (kind == MarkKind.checkIn && _scope.settings.checkoutReminder) {
        await _scope.reminders.requestPermission();
      }
      await _reconcileReminders();

      _setStep(l10n.stepStamping);
      final details = GeoStampDetails(
        kind: kind == MarkKind.checkIn ? StampKind.checkIn : StampKind.checkOut,
        personName: user.name,
        at: at,
        location: location,
        offline: offline,
      );
      final original = await shot.readAsBytes();
      final photo = await GeoStamp.renderToFile(original, details);
      // A smaller copy goes to the ERP with this mark. It goes through the queue so it survives a
      // lost connection or an app restart; the WhatsApp share stays an extra.
      await _scope.offlineQueue.addPhoto(
        mark,
        await GeoStamp.render(original, details, maxDimension: GeoStamp.uploadMaxDimension),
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
          ),
        ),
      );
    } on LocationFailure catch (e) {
      if (mounted) {
        setState(() => _step = null);
        await _showLocationProblem(e);
      }
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _step = null);
    }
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
    final openSettings = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        icon: const Icon(Icons.location_off_outlined),
        title: Text(l10n.locationNeeded),
        content: Text(locationMessage(l10n, failure)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(l10n.close)),
          if (failure.fix != LocationFix.none)
            FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(l10n.openSettings)),
        ],
      ),
    );
    if (openSettings == true) await _scope.location.openFix(failure.fix);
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
              Card(child: Padding(padding: const EdgeInsets.all(16), child: _statusBody(theme, l10n))),
              SectionHeader(l10n.quickActions),
              GridView.count(
                crossAxisCount: 4,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                mainAxisSpacing: 8,
                crossAxisSpacing: 8,
                childAspectRatio: 0.82,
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
    final offlineNow = _data == null && error != null && isNetworkError(error);
    if (_data == null && error != null && !offlineNow) {
      return ErrorRetry(message: describeError(l10n, error), onRetry: _load);
    }
    if (_data == null && !offlineNow) {
      return const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator()));
    }

    final record = _data?.todayRecord;
    final checkIn = _checkInTime;
    final children = <Widget>[
      // Without a connection the buttons still work: marks are queued and synced later.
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
    ];

    if (checkIn == null) {
      children.addAll([
        Icon(Icons.login, size: 40, color: theme.colorScheme.primary),
        const SizedBox(height: 8),
        Text(l10n.notCheckedIn, style: theme.textTheme.titleMedium, textAlign: TextAlign.center),
        const SizedBox(height: 16),
        PrimaryButton(icon: Icons.login, label: l10n.checkIn, onPressed: () => _mark(MarkKind.checkIn)),
      ]);
      return Column(children: children);
    }

    final title = _checkedOut
        ? (record?.isCheckedOut == true ? l10n.doneForToday : l10n.doneForTodayOffline)
        : (record != null ? l10n.checkedInAt(formatTime(checkIn)) : l10n.checkedInOfflineAt(formatTime(checkIn)));
    children.addAll([
      Text(title, style: theme.textTheme.titleMedium),
      if (record != null) ...[const SizedBox(height: 12), RecordDetails(record: record)],
      if (!_checkedOut) ...[
        const SizedBox(height: 16),
        PrimaryButton(icon: Icons.logout, label: l10n.checkOut, onPressed: () => _mark(MarkKind.checkOut)),
      ],
      if (_loading && _data != null)
        const Padding(padding: EdgeInsets.only(top: 12), child: LinearProgressIndicator()),
    ]);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: children);
  }
}
