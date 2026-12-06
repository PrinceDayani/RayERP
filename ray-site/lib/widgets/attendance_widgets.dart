import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/attendance_record.dart';
import '../utils/dates.dart';

String formatTime(DateTime value) => DateFormat.jm().format(value);

String formatDay(DateTime day) => DateFormat.yMMMEd().format(day);

String formatDateTime(DateTime value) => DateFormat.yMMMd().add_jm().format(value);

String formatMonth(DateTime month) => DateFormat.yMMMM().format(month);

String formatShortDay(DateTime day) => DateFormat.MMMd().format(day);

String statusLabel(AppLocalizations l10n, String status) => switch (status) {
      'present' => l10n.statusPresent,
      'late' => l10n.statusLate,
      'half-day' => l10n.statusHalfDay,
      'absent' => l10n.statusAbsent,
      _ => status,
    };

String approvalLabel(AppLocalizations l10n, String approvalStatus) => switch (approvalStatus) {
      'pending' => l10n.approvalPending,
      'approved' || 'auto-approved' => l10n.approvalApproved,
      'rejected' => l10n.approvalRejected,
      _ => approvalStatus,
    };

Future<void> openInMaps(AppLocalizations l10n, AttendanceLocation location) async {
  try {
    final opened = await launchUrl(Uri.parse(location.mapsUrl), mode: LaunchMode.externalApplication);
    if (!opened) AppScope.showMessage(l10n.noMapsApp);
  } on PlatformException catch (e) {
    AppScope.showMessage(l10n.couldNotOpenMaps(e.message ?? e.code));
  }
}

class StatusChip extends StatelessWidget {
  const StatusChip({super.key, required this.label, required this.color, this.icon});

  final String label;
  final Color color;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(20)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[Icon(icon, size: 14, color: color), const SizedBox(width: 4)],
          Text(
            label,
            style: Theme.of(context).textTheme.labelMedium?.copyWith(color: color, fontWeight: FontWeight.w600),
          ),
        ],
      ),
    );
  }
}

class RecordChips extends StatelessWidget {
  const RecordChips({super.key, required this.record});

  final AttendanceRecord record;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Wrap(
      spacing: 8,
      runSpacing: 6,
      children: [
        StatusChip(label: statusLabel(l10n, record.status), color: AppTheme.forStatus(record.status)),
        StatusChip(label: approvalLabel(l10n, record.approvalStatus), color: AppTheme.forApproval(record.approvalStatus)),
        if (record.overtimeHours > 0)
          StatusChip(
            label: l10n.overtimeShort(formatHours(record.overtimeHours)),
            color: AppTheme.halfDay,
            icon: Icons.more_time,
          ),
        if (record.capturedOffline)
          StatusChip(label: l10n.recordedOffline, color: AppTheme.offline, icon: Icons.cloud_off_outlined),
      ],
    );
  }
}

/// Tappable: opens the point in Google Maps.
class LocationLine extends StatelessWidget {
  const LocationLine({super.key, required this.label, required this.location});

  final String label;
  final AttendanceLocation location;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final l10n = context.l10n;
    final muted = theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant);
    return InkWell(
      onTap: () => openInMaps(l10n, location),
      borderRadius: BorderRadius.circular(8),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(Icons.place_outlined, size: 16, color: theme.colorScheme.primary),
            const SizedBox(width: 6),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    location.address == null ? label : '$label: ${location.address}',
                    style: theme.textTheme.bodySmall,
                  ),
                  Text(
                    [location.coordinates, if (location.accuracyLabel.isNotEmpty) location.accuracyLabel].join('  '),
                    style: muted,
                  ),
                  if (location.isMocked)
                    Text(
                      l10n.mockLocation,
                      style: theme.textTheme.bodySmall?.copyWith(color: AppTheme.absent, fontWeight: FontWeight.w600),
                    ),
                  if (location.distanceMeters != null)
                    location.outsideGeofence
                        ? Text(
                            l10n.outsideSiteArea(location.distanceMeters!),
                            style: theme.textTheme.bodySmall?.copyWith(color: AppTheme.absent, fontWeight: FontWeight.w600),
                          )
                        : Text(l10n.distanceFromSite(location.distanceMeters!), style: muted),
                ],
              ),
            ),
            const SizedBox(width: 6),
            Icon(Icons.open_in_new, size: 16, color: theme.colorScheme.primary, semanticLabel: l10n.openInMaps),
          ],
        ),
      ),
    );
  }
}

class RecordDetails extends StatelessWidget {
  const RecordDetails({super.key, required this.record});

  final AttendanceRecord record;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final l10n = context.l10n;
    final checkOut = record.checkOut;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          checkOut == null
              ? '${formatTime(record.checkIn)}  -  --'
              : '${formatTime(record.checkIn)}  -  ${formatTime(checkOut)}   (${formatHours(record.totalHours)})',
          style: theme.textTheme.titleSmall,
        ),
        const SizedBox(height: 8),
        RecordChips(record: record),
        if (record.checkInLocation != null) LocationLine(label: l10n.locationIn, location: record.checkInLocation!),
        if (record.checkOutLocation != null) LocationLine(label: l10n.locationOut, location: record.checkOutLocation!),
        if (record.notes != null)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(l10n.noteLabel(record.notes!), style: theme.textTheme.bodySmall),
          ),
        if (record.isRejected && record.rejectionReason != null)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(
              l10n.rejectedReason(record.rejectionReason!),
              style: theme.textTheme.bodySmall?.copyWith(color: AppTheme.absent),
            ),
          ),
      ],
    );
  }
}

class ErrorRetry extends StatelessWidget {
  const ErrorRetry({super.key, required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.cloud_off_outlined, size: 40, color: Theme.of(context).colorScheme.error),
          const SizedBox(height: 12),
          Text(message, textAlign: TextAlign.center),
          const SizedBox(height: 12),
          OutlinedButton.icon(onPressed: onRetry, icon: const Icon(Icons.refresh), label: Text(context.l10n.retry)),
        ],
      ),
    );
  }
}

class PrimaryButton extends StatelessWidget {
  const PrimaryButton({super.key, required this.label, required this.onPressed, this.icon, this.busy = false});

  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final child = busy
        ? const SizedBox.square(dimension: 22, child: CircularProgressIndicator(strokeWidth: 2.5))
        : Text(label);
    return SizedBox(
      width: double.infinity,
      height: 52,
      child: icon == null || busy
          ? FilledButton(onPressed: busy ? null : onPressed, child: child)
          : FilledButton.icon(onPressed: onPressed, icon: Icon(icon), label: child),
    );
  }
}

/// Blocks the screen with a spinner and a status line while a multi-step action runs.
class ProgressOverlay extends StatelessWidget {
  const ProgressOverlay({super.key, required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        const ModalBarrier(dismissible: false, color: Color(0x8A000000)),
        Center(
          child: Card(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 20),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const SizedBox.square(dimension: 24, child: CircularProgressIndicator(strokeWidth: 2.5)),
                  const SizedBox(width: 16),
                  Flexible(child: Text(message)),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}
