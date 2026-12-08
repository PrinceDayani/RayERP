import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/foundation.dart' show kDebugMode;
import 'package:flutter/material.dart';

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/role.dart';
import '../services/update_service.dart';
import '../widgets/ui.dart';
import '../widgets/update_banner.dart';
import 'approvals_screen.dart';
import 'leave_screen.dart';
import 'more_screen.dart';
import 'notifications_screen.dart';
import 'team_screen.dart';
import 'timesheet_screen.dart';
import 'today_screen.dart';

/// Bottom tabs follow the hierarchy: everyone with an Employee record gets Today and Timesheet;
/// team leaders and management add Team and Approvals (Leave then lives under More); Root without
/// an Employee record gets the review tabs only.
class HomeShell extends StatefulWidget {
  const HomeShell({super.key});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  late final AppScope _scope = AppScope.of(context);
  late final AppLifecycleListener _lifecycle;
  StreamSubscription<List<ConnectivityResult>>? _connectivity;
  Timer? _retryTimer;
  MyRole _role = MyRole.unknown;
  String _tab = 'today';
  late final UpdateService _updates = UpdateService(_scope.api);
  AppUpdate? _update;

  @override
  void initState() {
    super.initState();
    _lifecycle = AppLifecycleListener(onResume: _onResume);
    // Back in coverage: send what waited offline without waiting for the backoff or a resume
    _connectivity = Connectivity().onConnectivityChanged.listen((results) {
      if (results.any((r) => r != ConnectivityResult.none)) _syncOffline(force: true);
    });
    _start();
  }

  @override
  void dispose() {
    _retryTimer?.cancel();
    _connectivity?.cancel();
    _lifecycle.dispose();
    _scope.notifications.stop();
    super.dispose();
  }

  Future<void> _start() async {
    _scope.notifications.start();
    unawaited(_scope.push.start(onOpen: _openPush));
    await _scope.offlineQueue.loadFor(_scope.session.user!.id);
    await _scope.reports.photoUploads.loadFor(_scope.session.user!.id);
    // A slow photo upload must not keep a manager's tabs waiting
    await Future.wait([_syncOffline(force: true), _loadRole(), _checkForUpdate()]);
  }

  Future<void> _checkForUpdate() async {
    try {
      final update = await _updates.check();
      if (update != null && mounted) setState(() => _update = update);
    } on Exception {
      // Offline or the server is unreachable: the next launch or resume checks again.
    }
  }

  Future<void> _loadRole() async {
    try {
      final role = await _scope.team.myRole();
      if (!mounted) return;
      setState(() {
        _role = role;
        if (!role.hasEmployee && (_tab == 'today' || _tab == 'timesheet' || _tab == 'leave')) _tab = 'team';
      });
    } on Exception {
      // Offline at launch: keep the personal tabs; the role is fetched again on resume.
    }
  }

  /// A tapped push opens the screen its notification is about and marks it read, as a tap in the
  /// notification list does.
  Future<void> _openPush(Map<String, dynamic> data) async {
    MyRole? role;
    try {
      role = await _scope.team.myRole();
    } on Exception {
      role = null;
    }
    final id = data['notificationId'];
    if (id is String) {
      try {
        await _scope.notifications.markRead(id);
      } on Exception {
        // Marking read is cosmetic; the screen still opens.
      }
    }
    if (!mounted) return;
    final kind = data['kind'];
    final destination = notificationDestination(
      context,
      kind: kind is String ? kind : null,
      forReview: data['review'] == 'true',
      role: role,
    );
    if (destination != null) {
      await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => destination));
    }
    _scope.notifications.refresh();
  }

  void _onResume() {
    // Coming back often means coming back into coverage: don't wait out the backoff
    _syncOffline(force: true);
    _scope.notifications.refresh();
    _loadRole();
    _checkForUpdate();
  }

  /// Sends check-ins recorded without network and photos waiting to upload. Runs at launch, when
  /// the app comes back, and when a failed attempt's backoff runs out; [force] (launch, or the user
  /// asking) skips the backoff.
  Future<void> _syncOffline({bool force = false}) async {
    // Daily report and incident photos have their own queue
    unawaited(_scope.reports.photoUploads.sync(force: force).then((_) {}, onError: (Object error) {
      if (kDebugMode) debugPrint('Report photo sync failed: $error');
    }));
    if (!mounted || _scope.offlineQueue.items.isEmpty) return;
    final l10n = context.l10n;
    try {
      final outcome = await _scope.offlineQueue.sync(_scope.attendance, force: force);
      // One message at a time: the one that needs the person most
      final message = outcome.needsAction > 0
          ? l10n.syncNeedsActionCount(outcome.needsAction)
          : outcome.requested > 0
              ? l10n.syncRequestedCount(outcome.requested)
              : outcome.synced > 0
                  ? l10n.syncedCount(outcome.synced)
                  : outcome.rejectedPhotos.isNotEmpty
                      ? l10n.syncRejected(outcome.rejectedPhotos.first)
                      : null;
      if (message != null) AppScope.showMessage(message);
    } on Object catch (error) {
      // An unexpected failure must not stop the retry timer below
      if (kDebugMode) debugPrint('Offline sync failed: $error');
    } finally {
      _scheduleRetry();
    }
  }

  void _scheduleRetry() {
    _retryTimer?.cancel();
    final at = _scope.offlineQueue.retryAt;
    if (at == null || !mounted) return;
    final wait = at.difference(DateTime.now());
    _retryTimer = Timer(wait.isNegative ? Duration.zero : wait, () => _syncOffline());
  }

  Future<void> _signOut() async {
    final l10n = context.l10n;
    final unsynced = _scope.offlineQueue.items.length;
    if (unsynced > 0) {
      final proceed = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text(l10n.unsyncedTitle),
          content: Text(l10n.unsyncedBody(unsynced)),
          actions: [
            TextButton(onPressed: () => Navigator.pop(context, false), child: Text(l10n.cancel)),
            FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(l10n.signOut)),
          ],
        ),
      );
      if (proceed != true) return;
    }
    // While the session is still valid; logging out ends it on the server.
    await _scope.push.unregister();
    try {
      await _scope.api.logout();
    } on Exception {
      AppScope.showMessage(l10n.signedOutLocally);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final role = _role;
    final personal = role.hasEmployee;
    final reviewer = role.isApprover;

    final tabs = <({String id, String title, IconData icon, IconData selected, Widget page})>[
      if (personal)
        (id: 'today', title: l10n.tabToday, icon: Icons.today_outlined, selected: Icons.today, page: TodayScreen(onSyncRequested: () => _syncOffline(force: true))),
      if (reviewer)
        (
          id: 'team',
          title: l10n.tabTeam,
          icon: Icons.groups_outlined,
          selected: Icons.groups,
          page: TeamScreen(isManagement: role.isManagement, onOpenApprovals: () => setState(() => _tab = 'approvals')),
        ),
      if (reviewer)
        (id: 'approvals', title: l10n.tabApprovals, icon: Icons.fact_check_outlined, selected: Icons.fact_check, page: const ApprovalsScreen()),
      if (personal)
        (id: 'timesheet', title: l10n.tabTimesheet, icon: Icons.schedule_outlined, selected: Icons.schedule, page: const TimesheetScreen()),
      if (personal && !reviewer)
        (id: 'leave', title: l10n.tabLeave, icon: Icons.beach_access_outlined, selected: Icons.beach_access, page: const LeaveScreen()),
      (id: 'more', title: l10n.tabMore, icon: Icons.menu, selected: Icons.menu_open, page: MoreScreen(role: role, onSignOut: _signOut)),
    ];
    final index = tabs.indexWhere((t) => t.id == _tab).clamp(0, tabs.length - 1);

    return Scaffold(
      appBar: AppBar(
        title: BrandTitle(index == 0 && tabs[0].id == 'today' ? l10n.appTitle : tabs[index].title),
        actions: [
          ValueListenableBuilder<int>(
            valueListenable: _scope.notifications.unread,
            builder: (context, unread, _) => IconButton(
              tooltip: l10n.notifications,
              onPressed: () async {
                await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const NotificationsScreen()));
                _scope.notifications.refresh();
              },
              icon: Badge(
                isLabelVisible: unread > 0,
                backgroundColor: AppTheme.brand,
                label: Text(unread > 99 ? '99+' : '$unread'),
                child: const Icon(Icons.notifications_none),
              ),
            ),
          ),
          const SizedBox(width: 4),
        ],
      ),
      body: Column(
        children: [
          if (_update case final update?)
            UpdateBanner(update: update, service: _updates, onClosed: () => setState(() => _update = null)),
          Expanded(child: IndexedStack(index: index, children: [for (final tab in tabs) tab.page])),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: index,
        onDestinationSelected: (value) => setState(() => _tab = tabs[value].id),
        destinations: [
          for (final tab in tabs)
            NavigationDestination(icon: Icon(tab.icon), selectedIcon: Icon(tab.selected), label: tab.title),
        ],
      ),
    );
  }
}
