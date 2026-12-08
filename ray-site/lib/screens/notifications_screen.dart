import 'package:flutter/material.dart';
import 'package:intl/intl.dart' show DateFormat;

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/role.dart';
import '../models/site_records.dart';
import '../utils/errors.dart';
import '../widgets/ui.dart';
import 'announcements_screen.dart';
import 'approvals_screen.dart';
import 'history_screen.dart';
import 'incidents_screen.dart';
import 'leave_screen.dart';
import 'material_requests_screen.dart';

/// The screen a notification is about, from its `metadata.kind`; null when there is none to open.
/// Review items open Approvals for people who approve ([role]). Tapped push messages use it too.
Widget? notificationDestination(BuildContext context, {required String? kind, required bool forReview, MyRole? role}) {
  final l10n = context.l10n;
  final reviewing = forReview && (role?.isApprover ?? false);
  Widget titled(String title, Widget body) => Scaffold(appBar: AppBar(title: Text(title)), body: body);
  return switch (kind) {
    'leave' when reviewing => titled(l10n.tabApprovals, const ApprovalsScreen(initialTab: ApprovalsScreen.leaveTab)),
    'leave' => titled(l10n.myLeave, const LeaveScreen()),
    'attendance' when reviewing =>
      titled(l10n.tabApprovals, const ApprovalsScreen(initialTab: ApprovalsScreen.attendanceTab)),
    'attendance' => titled(l10n.tabHistory, const HistoryScreen()),
    'join_claim' => titled(l10n.tabApprovals, const ApprovalsScreen(initialTab: ApprovalsScreen.newJoinersTab)),
    'incident' => const IncidentsScreen(),
    'material' => const MaterialRequestsScreen(),
    'announcement' => const AnnouncementsScreen(),
    _ => null,
  };
}

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  late final AppScope _scope = AppScope.of(context);

  /// Bumped after marking read, so the list reloads.
  final _changed = ValueNotifier(0);
  MyRole? _role;

  @override
  void initState() {
    super.initState();
    _loadRole();
  }

  @override
  void dispose() {
    _changed.dispose();
    super.dispose();
  }

  /// Decides whether review notifications open Approvals; without it they open the person's own screens.
  Future<void> _loadRole() async {
    try {
      final role = await _scope.team.myRole();
      if (mounted) setState(() => _role = role);
    } on Exception {
      return;
    }
  }

  Future<void> _markAll() async {
    final l10n = context.l10n;
    try {
      await _scope.notifications.markAllRead();
      _changed.value++;
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    }
  }

  Future<void> _open(AppNotification item) async {
    final destination = _destination(item);
    if (!item.read) {
      try {
        await _scope.notifications.markRead(item.id);
        _changed.value++;
      } on Exception {
        // Marking read is cosmetic; the item still opens.
      }
    }
    if (destination != null && mounted) {
      await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => destination));
    }
  }

  Widget? _destination(AppNotification item) =>
      notificationDestination(context, kind: item.kind, forReview: item.forReview, role: _role);

  IconData _icon(String type) => switch (type) {
        'success' => Icons.check_circle_outline,
        'warning' => Icons.warning_amber_outlined,
        'error' => Icons.report_outlined,
        _ => Icons.notifications_none,
      };

  Color _color(String type) => switch (type) {
        'success' => AppTheme.present,
        'warning' => AppTheme.late,
        'error' => AppTheme.absent,
        _ => AppTheme.brand,
      };

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final when = DateFormat.MMMd().add_jm();
    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.notifications),
        actions: [
          ValueListenableBuilder<int>(
            valueListenable: _scope.notifications.unread,
            builder: (context, unread, _) =>
                unread > 0 ? TextButton(onPressed: _markAll, child: Text(l10n.markAllRead)) : const SizedBox.shrink(),
          ),
        ],
      ),
      body: PagedList<AppNotification>(
        load: (page) => _scope.notifications.list(page: page),
        refreshOn: _changed,
        emptyIcon: Icons.notifications_none,
        emptyText: l10n.noNotifications,
        itemBuilder: (context, n) => Card(
          color: n.read ? Colors.white : AppTheme.brand.withValues(alpha: 0.04),
          child: ListTile(
            onTap: () => _open(n),
            leading: Icon(_icon(n.type), color: _color(n.type)),
            title: Text(
              n.title,
              style: TextStyle(fontWeight: n.read ? FontWeight.w500 : FontWeight.w700),
            ),
            subtitle: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (n.message.isNotEmpty) Text(n.message),
                const SizedBox(height: 4),
                Text(
                  when.format(n.createdAt),
                  style: theme.textTheme.labelSmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
                ),
              ],
            ),
            trailing: n.read
                ? (_destination(n) == null ? null : const Icon(Icons.chevron_right))
                : const CircleAvatar(radius: 4, backgroundColor: AppTheme.brand),
          ),
        ),
      ),
    );
  }
}
