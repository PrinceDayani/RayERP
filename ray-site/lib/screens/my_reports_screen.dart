import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/daily_report.dart';
import '../services/site_photo_queue.dart';
import '../utils/dates.dart';
import '../widgets/attendance_widgets.dart';
import '../widgets/site_form_widgets.dart';
import '../widgets/ui.dart';
import 'daily_report_screen.dart';

bool _isReportPhoto(QueuedSitePhoto photo) => photo.target == SitePhotoTarget.report;

/// The user's own daily reports across their projects, newest first.
class MyReportsScreen extends StatefulWidget {
  const MyReportsScreen({super.key});

  @override
  State<MyReportsScreen> createState() => _MyReportsScreenState();
}

class _MyReportsScreenState extends State<MyReportsScreen> {
  late final AppScope _scope = AppScope.of(context);
  late final String _userId = _scope.session.user!.id;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      final uploads = _scope.reports.photoUploads;
      await uploads.loadFor(_userId);
      unawaited(uploads.sync());
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Scaffold(
      appBar: AppBar(title: Text(l10n.myReports)),
      body: PagedList<DailyReport>(
        load: (page) => _scope.reports.myReports(_userId, page: page),
        refreshOn: _scope.reports.revision,
        emptyIcon: Icons.assignment_outlined,
        emptyText: l10n.myReportsEmpty,
        header: PendingUploadsCard(queue: _scope.reports.photoUploads, where: _isReportPhoto),
        itemBuilder: (context, report) => _ReportCard(
          report: report,
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute<void>(builder: (_) => ReportDetailScreen(report: report)),
          ),
        ),
      ),
    );
  }
}

class _ReportCard extends StatelessWidget {
  const _ReportCard({required this.report, required this.onTap});

  final DailyReport report;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final muted = theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant);
    final queue = AppScope.of(context).reports.photoUploads;
    return Card(
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      formatDay(report.day),
                      style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                    ),
                  ),
                  StatusChip(label: statusWord(l10n, report.status), color: siteStatusColor(report.status)),
                ],
              ),
              if (report.projectName.isNotEmpty) ...[
                const SizedBox(height: 4),
                Text(report.projectName, style: theme.textTheme.bodyMedium),
              ],
              const SizedBox(height: 6),
              ListenableBuilder(
                listenable: queue,
                builder: (context, _) {
                  final waiting = queue.forRecord(report.id).length;
                  return Text(
                    [
                      formatHours(report.totalHours),
                      if (report.workers > 0) l10n.workersCount(report.workers),
                      if (report.photos.isNotEmpty) l10n.incidentPhotoCount(report.photos.length),
                      if (waiting > 0) l10n.pendingPhotos(waiting),
                    ].join('  |  '),
                    style: muted,
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Everything in one of the user's reports, its photos, and an edit button while it can change.
class ReportDetailScreen extends StatefulWidget {
  const ReportDetailScreen({super.key, required this.report});

  final DailyReport report;

  @override
  State<ReportDetailScreen> createState() => _ReportDetailScreenState();
}

class _ReportDetailScreenState extends State<ReportDetailScreen> {
  late final AppScope _scope = AppScope.of(context);

  /// Labels of the template's custom fields, to show their values by name.
  Map<String, String> _labels = const {};

  @override
  void initState() {
    super.initState();
    if (widget.report.customFieldValues.isNotEmpty) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _loadLabels());
    }
  }

  Future<void> _loadLabels() async {
    try {
      final template = await _scope.reports.template(widget.report.projectId);
      if (!mounted || template == null) return;
      setState(() => _labels = {for (final f in template.fields) f.key: f.label});
    } on Exception catch (e) {
      // The values still show under their keys.
      if (kDebugMode) debugPrint('Report template labels not loaded: $e');
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final report = widget.report;
    final muted = theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant);
    return Scaffold(
      appBar: AppBar(title: Text(l10n.reportDetailTitle)),
      floatingActionButton: report.editable
          ? FloatingActionButton.extended(
              onPressed: () => Navigator.of(context).pushReplacement(
                MaterialPageRoute<void>(builder: (_) => DailyReportScreen(report: report)),
              ),
              icon: const Icon(Icons.edit_outlined),
              label: Text(l10n.editReport),
            )
          : null,
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 96),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(formatDay(report.day),
                            style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
                      ),
                      StatusChip(label: statusWord(l10n, report.status), color: siteStatusColor(report.status)),
                    ],
                  ),
                  if (report.projectName.isNotEmpty) Text(report.projectName),
                  if (report.acknowledgedBy.isNotEmpty) Text(l10n.acknowledgedBy(report.acknowledgedBy), style: muted),
                ],
              ),
            ),
          ),
          PendingUploadsCard(queue: _scope.reports.photoUploads, where: (p) => p.recordId == report.id),
          _Block(title: l10n.activities, lines: [
            for (final a in report.activities)
              [
                a.description,
                '${categoryLabel(l10n, a.category)}, ${formatHours(a.hoursSpent)}',
                if (a.quantityDone != null) '${plainNumber(a.quantityDone!)} ${a.unit ?? ''}'.trim(),
                ?a.quantityCompleted,
              ].join('  |  '),
          ]),
          _Block(title: l10n.sectionWeather, lines: [
            if (report.weather != null)
              [weatherLabel(l10n, report.weather!), ?report.weatherRemarks].join('  |  '),
          ]),
          _Block(title: l10n.sectionManpower, lines: [
            for (final m in report.manpower)
              '${tradeLabel(l10n, m.trade)}: ${m.ownCount} ${l10n.ownCount}, ${m.subcontractorCount} ${l10n.subcontractorCount}',
          ]),
          _Block(title: l10n.sectionEquipment, lines: [
            for (final e in report.equipment)
              '${e.name}: ${l10n.workingHours} ${plainNumber(e.workingHours)}, ${l10n.idleHours} ${plainNumber(e.idleHours)}',
          ]),
          _Block(title: l10n.sectionMaterialsReceived, lines: [
            for (final m in report.materialsReceived) '${plainNumber(m.quantity)} ${m.unit} ${m.item}',
          ]),
          _Block(title: l10n.sectionMaterialsConsumed, lines: [
            for (final m in report.materialsConsumed) '${plainNumber(m.quantity)} ${m.unit} ${m.item}',
          ]),
          _Block(title: l10n.sectionHindrances, lines: [
            for (final h in report.hindrances) '${h.fromTime}-${h.toTime}  ${causeLabel(l10n, h.cause)}: ${h.description}',
          ]),
          _Block(title: l10n.sectionSafety, lines: [?report.safetyObservations]),
          _Block(title: l10n.blockers, lines: [
            for (final b in report.blockers)
              '${severityLabel(l10n, b.severity)}: ${b.description}${b.resolved ? '  (${l10n.wordResolved})' : ''}',
          ]),
          _Block(title: l10n.sectionTemplate, lines: [
            for (final entry in report.customFieldValues.entries) '${_labels[entry.key] ?? entry.key}: ${entry.value}',
          ]),
          _Block(title: l10n.sectionNotes, lines: [...report.nextSteps, ?report.notes]),
          if (report.photos.isNotEmpty)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(l10n.sitePhotos, style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 10,
                      runSpacing: 10,
                      children: [
                        for (final photo in report.photos)
                          Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              RemotePhoto(
                                load: () => _scope.reports.photo(report.projectId, report.id, photo.id),
                                caption: photo.takenAt == null ? null : formatDateTime(photo.takenAt!),
                              ),
                              if (photo.takenAt != null)
                                SizedBox(
                                  width: 104,
                                  child: Text(
                                    l10n.photoTakenAt(formatTime(photo.takenAt!)),
                                    style: muted,
                                    maxLines: 2,
                                    textAlign: TextAlign.center,
                                  ),
                                ),
                            ],
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// A titled block of the report detail; hidden when it has no lines.
class _Block extends StatelessWidget {
  const _Block({required this.title, required this.lines});

  final String title;
  final List<String> lines;

  @override
  Widget build(BuildContext context) {
    final visible = lines.where((l) => l.trim().isNotEmpty).toList();
    if (visible.isEmpty) return const SizedBox.shrink();
    final theme = Theme.of(context);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(title, style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700, color: AppTheme.brand)),
            const SizedBox(height: 6),
            for (final line in visible)
              Padding(padding: const EdgeInsets.only(bottom: 4), child: Text(line)),
          ],
        ),
      ),
    );
  }
}
