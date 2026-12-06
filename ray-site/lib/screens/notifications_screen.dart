import 'package:flutter/material.dart';
import 'package:intl/intl.dart' show DateFormat;

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/site_records.dart';
import '../utils/errors.dart';
import '../widgets/ui.dart';

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  late final AppScope _scope = AppScope.of(context);
  List<AppNotification>? _items;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final items = await _scope.notifications.list();
      if (mounted) setState(() => _items = items);
    } on Exception catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  Future<void> _markAll() async {
    final l10n = context.l10n;
    try {
      await _scope.notifications.markAllRead();
      await _load();
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    }
  }

  Future<void> _open(AppNotification item) async {
    if (item.read) return;
    try {
      await _scope.notifications.markRead(item.id);
      await _load();
    } on Exception {
      // Marking read is cosmetic; the list still shows the item.
    }
  }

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
    final items = _items;
    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.notifications),
        actions: [
          if (items != null && items.any((n) => !n.read))
            TextButton(onPressed: _markAll, child: Text(l10n.markAllRead)),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(16),
          children: [
            if (items == null && _error != null)
              Padding(padding: const EdgeInsets.all(24), child: Text(describeError(l10n, _error!)))
            else if (items == null)
              const Padding(padding: EdgeInsets.all(48), child: Center(child: CircularProgressIndicator()))
            else if (items.isEmpty)
              EmptyState(icon: Icons.notifications_none, message: l10n.noNotifications)
            else
              for (final n in items)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Card(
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
                            DateFormat.MMMd().add_jm().format(n.createdAt),
                            style: theme.textTheme.labelSmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
                          ),
                        ],
                      ),
                      trailing: n.read ? null : const CircleAvatar(radius: 4, backgroundColor: AppTheme.brand),
                    ),
                  ),
                ),
          ],
        ),
      ),
    );
  }
}
