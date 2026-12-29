import 'package:flutter/material.dart';

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/attendance_record.dart';
import '../models/leave.dart';
import '../models/timesheet.dart';
import '../services/api_client.dart';
import '../services/attendance_service.dart';
import '../services/month_report.dart';
import '../utils/dates.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';
import '../widgets/month_calendar.dart';
import '../widgets/ui.dart';
import 'photo_gallery_screen.dart';
import 'request_screen.dart';

class HistoryScreen extends StatefulWidget {
  const HistoryScreen({super.key});

  @override
  State<HistoryScreen> createState() => _HistoryScreenState();
}

class _HistoryScreenState extends State<HistoryScreen> {
  /// Two years back plus the current month; the last page is the current month.
  static const _pageCount = 25;

  late final AppScope _scope = AppScope.of(context);
  final _pager = PageController(initialPage: _pageCount - 1);
  final Map<String, MyAttendance> _months = {};
  final Map<String, Object> _errors = {};
  List<LeaveRecord> _approvedLeaves = const [];
  int _page = _pageCount - 1;
  DateTime? _selected;
  bool _calendar = true;

  @override
  void initState() {
    super.initState();
    _scope.attendance.revision.addListener(_reloadAll);
    _scope.leaves.revision.addListener(_loadLeaves);
    _load(_monthAt(_page));
    _loadLeaves();
  }

  @override
  void dispose() {
    _scope.attendance.revision.removeListener(_reloadAll);
    _scope.leaves.revision.removeListener(_loadLeaves);
    _pager.dispose();
    super.dispose();
  }

  DateTime _monthAt(int page) {
    final now = DateTime.now();
    return DateTime(now.year, now.month - (_pageCount - 1 - page));
  }

  DateTime get _month => _monthAt(_page);

  String _key(DateTime month) => isoDay(month).substring(0, 7);

  bool get _isCurrentMonth => _page == _pageCount - 1;

  Future<void> _load(DateTime month) async {
    final key = _key(month);
    setState(() => _errors.remove(key));
    try {
      final data = await _scope.attendance.mine(
        DateTime(month.year, month.month, 1),
        DateTime(month.year, month.month + 1, 0),
      );
      if (mounted) setState(() => _months[key] = data);
    } on Exception catch (e) {
      if (mounted) setState(() => _errors[key] = e);
    }
  }

  Future<void> _reloadAll() async {
    _months.clear();
    await _load(_month);
  }

  /// Leave days only colour the calendar, so a failure keeps the last known ones (none for
  /// accounts without an Employee record); attendance itself reports connection problems.
  Future<void> _loadLeaves() async {
    try {
      final mine = await _scope.leaves.mine();
      if (mounted) setState(() => _approvedLeaves = mine.approved);
    } on ApiException catch (e) {
      if (e.statusCode == 403 && mounted) setState(() => _approvedLeaves = const []);
    } on Exception {
      return;
    }
  }

  void _onPageChanged(int page) {
    setState(() {
      _page = page;
      _selected = null;
    });
    if (!_months.containsKey(_key(_month))) _load(_month);
  }

  void _goTo(int page) => _pager.animateToPage(page, duration: const Duration(milliseconds: 280), curve: Curves.easeOutCubic);

  Future<void> _openRequest() async {
    final l10n = context.l10n;
    final sent = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => const RequestScreen()));
    if (sent == true) AppScope.showMessage(l10n.requestSent);
  }

  Future<void> _export() async {
    final l10n = context.l10n;
    final records = _months[_key(_month)]?.records ?? const <AttendanceRecord>[];
    if (records.isEmpty) {
      AppScope.showMessage(l10n.exportNothing);
      return;
    }
    final asPdf = await showModalBottomSheet<bool>(
      context: context,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(title: Text(l10n.exportMonth)),
            ListTile(
              leading: const Icon(Icons.picture_as_pdf_outlined),
              title: Text(l10n.exportPdf),
              onTap: () => Navigator.pop(context, true),
            ),
            ListTile(
              leading: const Icon(Icons.table_chart_outlined),
              title: Text(l10n.exportCsv),
              onTap: () => Navigator.pop(context, false),
            ),
            const SizedBox(height: 8),
          ],
        ),
      ),
    );
    if (asPdf == null) return;
    try {
      await MonthReport(personName: _scope.session.user!.name, month: _month, records: records).share(asPdf: asPdf);
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    }
  }

  /// A day's details, with its photos while the server still keeps them.
  Widget _dayDetails(AttendanceRecord record) {
    final photos = record.photos(_scope.session.user!.name);
    if (photos.isEmpty) return RecordDetails(record: record);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        RecordDetails(record: record),
        const SizedBox(height: 8),
        OutlinedButton.icon(
          onPressed: () => Navigator.of(context).push(
            MaterialPageRoute<void>(builder: (_) => PhotoViewerScreen(photos: photos, title: formatDay(record.day))),
          ),
          icon: const Icon(Icons.photo_library_outlined, size: 18),
          label: Text(context.l10n.photosCount(photos.length)),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final l10n = context.l10n;
    final key = _key(_month);
    final data = _months[key];
    final error = _errors[key];
    final selectedRecord = _selected == null
        ? null
        : data?.records.where((r) => r.day == _selected).firstOrNull;
    final selectedLeave = _selected == null ? null : _approvedLeaves.where((l) => l.covers(_selected!)).firstOrNull;

    return Scaffold(
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _openRequest,
        icon: const Icon(Icons.edit_calendar_outlined),
        label: Text(l10n.request),
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          await _load(_month);
          await _loadLeaves();
        },
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
          children: [
            Row(
              children: [
                IconButton(
                  tooltip: l10n.previousMonth,
                  onPressed: _page == 0 ? null : () => _goTo(_page - 1),
                  icon: const Icon(Icons.chevron_left),
                ),
                Expanded(
                  child: Column(
                    children: [
                      Text(formatMonth(_month), textAlign: TextAlign.center, style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
                      if (!_isCurrentMonth)
                        TextButton(
                          onPressed: () => _goTo(_pageCount - 1),
                          style: TextButton.styleFrom(visualDensity: VisualDensity.compact),
                          child: Text(l10n.backToToday),
                        ),
                    ],
                  ),
                ),
                IconButton(
                  tooltip: l10n.nextMonth,
                  onPressed: _isCurrentMonth ? null : () => _goTo(_page + 1),
                  icon: const Icon(Icons.chevron_right),
                ),
                IconButton(
                  tooltip: l10n.photoGallery,
                  onPressed: () => Navigator.of(context).push(
                    MaterialPageRoute<void>(builder: (_) => const PhotoGalleryScreen()),
                  ),
                  icon: const Icon(Icons.photo_library_outlined),
                ),
                IconButton(tooltip: l10n.exportMonth, onPressed: _export, icon: const Icon(Icons.ios_share)),
              ],
            ),
            if (data != null) ...[
              const SizedBox(height: 4),
              _MonthCounts(
                counts: MonthAttendanceCounts.from(
                  month: _month,
                  records: data.records,
                  leaves: _approvedLeaves,
                  today: data.today,
                ),
              ),
              const SizedBox(height: 8),
            ],
            const SizedBox(height: 4),
            SegmentedButton<bool>(
              segments: [
                ButtonSegment(value: true, icon: const Icon(Icons.calendar_view_month), label: Text(l10n.calendarView)),
                ButtonSegment(value: false, icon: const Icon(Icons.view_list), label: Text(l10n.listView)),
              ],
              selected: {_calendar},
              onSelectionChanged: (s) => setState(() => _calendar = s.first),
            ),
            const SizedBox(height: 12),
            if (_calendar) ...[
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(10),
                  child: LayoutBuilder(
                    builder: (context, constraints) => SizedBox(
                      height: MonthCalendar.heightFor(constraints.maxWidth),
                      child: PageView.builder(
                        controller: _pager,
                        itemCount: _pageCount,
                        onPageChanged: _onPageChanged,
                        itemBuilder: (context, page) {
                          final month = _monthAt(page);
                          return MonthCalendar(
                            month: month,
                            records: _months[_key(month)]?.records ?? const [],
                            leaves: _approvedLeaves,
                            selected: _selected,
                            onDayTap: (day) => setState(() => _selected = day == _selected ? null : day),
                          );
                        },
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 10),
              const CalendarLegend(),
              if (data == null && error == null) const Padding(padding: EdgeInsets.only(top: 8), child: LinearProgressIndicator()),
              if (error != null && data == null) ErrorRetry(message: describeError(l10n, error), onRetry: () => _load(_month)),
              if (_selected != null) ...[
                SectionHeader(formatDay(_selected!)),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: selectedRecord != null
                        ? _dayDetails(selectedRecord)
                        : selectedLeave != null
                            ? Row(
                                children: [
                                  const Icon(Icons.beach_access, color: AppTheme.leave),
                                  const SizedBox(width: 8),
                                  Expanded(child: Text(l10n.onLeaveThatDay)),
                                ],
                              )
                            : Text(l10n.noAttendanceOn(formatDay(_selected!))),
                  ),
                ),
              ],
            ],
            if (data != null) ...[
              SectionHeader(l10n.monthSummary),
              _SummaryGrid(summary: MonthSummary.from(data.records)),
              if (!_calendar) ...[
                const SizedBox(height: 12),
                if (data.records.isEmpty)
                  EmptyState(icon: Icons.event_busy_outlined, message: l10n.noAttendanceIn(formatMonth(_month)))
                else
                  for (final record in data.records)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: Card(
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              SizedBox(
                                width: 44,
                                child: Column(
                                  children: [
                                    Text('${record.day.day}', style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                                    Text(MaterialLocalizations.of(context).narrowWeekdays[record.day.weekday % 7],
                                        style: theme.textTheme.labelSmall),
                                  ],
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(child: _dayDetails(record)),
                            ],
                          ),
                        ),
                      ),
                    ),
              ],
            ] else if (!_calendar && error != null)
              ErrorRetry(message: describeError(l10n, error), onRetry: () => _load(_month)),
          ],
        ),
      ),
    );
  }
}

/// Month at a glance: hours worked and days present (half days included), half, leave, absent.
class _MonthCounts extends StatelessWidget {
  const _MonthCounts({required this.counts});

  final MonthAttendanceCounts counts;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final tiles = <(String, String, Color?)>[
      (l10n.tsHoursWorked, formatDecimalHours(counts.hours), null),
      (l10n.statusPresent, '${counts.present}', AppTheme.present),
      (l10n.statusHalfDay, '${counts.halfDays}', AppTheme.halfDay),
      (l10n.legendLeave, '${counts.leave}', AppTheme.leave),
      (l10n.statusAbsent, '${counts.absent}', AppTheme.absent),
    ];
    return Card(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            LayoutBuilder(
              builder: (context, constraints) {
                final columns = constraints.maxWidth >= 440 ? tiles.length : 3;
                final width = (constraints.maxWidth - (columns - 1) * 8) / columns;
                return Wrap(
                  spacing: 8,
                  runSpacing: 12,
                  children: [
                    for (final (label, value, color) in tiles)
                      SizedBox(
                        width: width,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            FittedBox(
                              fit: BoxFit.scaleDown,
                              alignment: Alignment.centerLeft,
                              child: Text(
                                value,
                                style: theme.textTheme.titleLarge?.copyWith(
                                  color: color ?? theme.colorScheme.primary,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                            Text(label, style: theme.textTheme.labelMedium, maxLines: 2, overflow: TextOverflow.ellipsis),
                          ],
                        ),
                      ),
                  ],
                );
              },
            ),
            const SizedBox(height: 8),
            Text(
              l10n.tsAbsentHint,
              style: theme.textTheme.labelSmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
            ),
          ],
        ),
      ),
    );
  }
}

class _SummaryGrid extends StatelessWidget {
  const _SummaryGrid({required this.summary});

  final MonthSummary summary;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final tiles = <(String, String, Color?)>[
      (l10n.summaryPresent, '${summary.presentDays}', AppTheme.present),
      (l10n.summaryLate, '${summary.lateDays}', AppTheme.late),
      (l10n.summaryHalfDays, '${summary.halfDays}', AppTheme.halfDay),
      (l10n.summaryTotalHours, formatHours(summary.totalHours), null),
      (l10n.summaryOvertime, formatHours(summary.overtimeHours), AppTheme.halfDay),
      (l10n.summaryPending, '${summary.pendingCount}', AppTheme.pending),
    ];
    return LayoutBuilder(
      builder: (context, constraints) {
        final width = (constraints.maxWidth - 16) / 3;
        return Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final (label, value, color) in tiles)
              SizedBox(width: width, child: StatTile(label: label, value: value, color: color)),
          ],
        );
      },
    );
  }
}
