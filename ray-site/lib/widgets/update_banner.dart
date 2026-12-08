import 'package:flutter/material.dart';

import '../app_scope.dart';
import '../l10n/l10n.dart';
import '../services/error_log.dart';
import '../services/update_service.dart';

/// Offers a newer version above the tabs. Never forced: "Later" hides it for a day.
class UpdateBanner extends StatefulWidget {
  const UpdateBanner({super.key, required this.update, required this.service, required this.onClosed});

  final AppUpdate update;
  final UpdateService service;
  final VoidCallback onClosed;

  @override
  State<UpdateBanner> createState() => _UpdateBannerState();
}

class _UpdateBannerState extends State<UpdateBanner> {
  double? _progress;

  Future<void> _later() async {
    await widget.service.snooze(widget.update);
    widget.onClosed();
  }

  Future<void> _install() async {
    final l10n = context.l10n;
    if (!await widget.service.canInstall()) {
      AppScope.showMessage(l10n.appUpdateAllowInstall);
      return;
    }
    setState(() => _progress = 0);
    try {
      final started = await widget.service.install(
        widget.update,
        onProgress: (progress) {
          if (mounted) setState(() => _progress = progress);
        },
      );
      if (!started) AppScope.showMessage(l10n.appUpdateFailed);
    } on Exception catch (error, stack) {
      await ErrorLog.record(error, stack);
      AppScope.showMessage(l10n.appUpdateFailed);
    } finally {
      if (mounted) setState(() => _progress = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final progress = _progress;
    final notes = widget.update.notes;
    return Material(
      color: theme.colorScheme.secondaryContainer,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 8, 4),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(Icons.system_update, color: theme.colorScheme.onSecondaryContainer),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(l10n.appUpdateTitle, style: theme.textTheme.titleSmall),
                      Text(l10n.appUpdateReady(widget.update.version), style: theme.textTheme.bodySmall),
                      if (notes != null && notes.isNotEmpty)
                        Text(notes, style: theme.textTheme.bodySmall, maxLines: 3, overflow: TextOverflow.ellipsis),
                    ],
                  ),
                ),
              ],
            ),
            if (progress != null) ...[
              const SizedBox(height: 8),
              LinearProgressIndicator(value: progress),
              const SizedBox(height: 4),
              Text(l10n.appUpdateDownloading((progress * 100).round()), style: theme.textTheme.bodySmall),
              const SizedBox(height: 8),
            ] else
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  TextButton(onPressed: _later, child: Text(l10n.appUpdateLater)),
                  FilledButton(onPressed: _install, child: Text(l10n.appUpdateNow)),
                ],
              ),
          ],
        ),
      ),
    );
  }
}
