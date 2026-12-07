import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/team_reports.dart';
import '../utils/dates.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';
import '../widgets/ui.dart';
import 'daily_report_screen.dart' show categoryLabel, severityLabel;
import 'leave_screen.dart' show leaveTypeLabel;
import 'team_mark_screen.dart';
import 'team_work_hours_view.dart';
import 'timesheet_view.dart';

/// Team leaders and management: today's board, the month timesheet, the team's work hours, team
/// site reports, and (management) the dashboard.
class TeamScreen extends StatelessWidget {
  const TeamScreen({super.key, required this.isManagement, required this.onOpenApprovals});

  final bool isManagement;
  final VoidCallback onOpenApprovals;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final tabs = [
      if (isManagement) (Tab(icon: const Icon(Icons.space_dashboard_outlined, size: 20), text: l10n.tabDashboard), DashboardView(onOpenApprovals: onOpenApprovals)),
      (Tab(icon: const Icon(Icons.today_outlined, size: 20), text: l10n.tabToday), const TeamTodayView()),
      (Tab(icon: const Icon(Icons.grid_on_outlined, size: 20), text: l10n.tabTimesheet), const TimesheetView()),
      (Tab(icon: const Icon(Icons.schedule_outlined, size: 20), text: l10n.tsTabTeam), const TeamWorkHoursView()),
      (Tab(icon: const Icon(Icons.assignment_outlined, size: 20), text: l10n.tabSiteReports), const SiteReportsView()),
    ];
    return DefaultTabController(
      length: tabs.length,
      child: Column(
        children: [
          Material(
            color: Colors.white,
            child: TabBar(
              isScrollable: true,
              tabAlignment: TabAlignment.start,
              tabs: [for (final t in tabs) t.$1],
            ),
          ),
          Expanded(child: TabBarView(children: [for (final t in tabs) t.$2])),
        ],
      ),
    );
  }
}

class DashboardView extends StatefulWidget {
  const DashboardView({super.key, required this.onOpenApprovals});

  final VoidCallback onOpenApprovals;

  @override
  State<DashboardView> createState() => _DashboardViewState();
}

class _DashboardViewState extends State<DashboardView> {
  late final AppScope _scope = AppScope.of(context);
  Dashboard? _data;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _scope.attendance.revision.addListener(_load);
    _scope.siteRequests.revision.addListener(_load);
    _scope.leaves.revision.addListener(_load);
    _load();
  }

  @override
  void dispose() {
    _scope.attendance.revision.removeListener(_load);
    _scope.siteRequests.revision.removeListener(_load);
    _scope.leaves.revision.removeListener(_load);
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final data = await _scope.team.dashboard();
      if (mounted) setState(() => _data = data);
    } on Exception catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final data = _data;
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
        children: [
          if (data == null && _error != null)
            ErrorRetry(message: describeError(l10n, _error!), onRetry: _load)
          else if (data == null)
            const Padding(padding: EdgeInsets.all(48), child: Center(child: CircularProgressIndicator()))
          else ...[
            SectionHeader(l10n.todayHeading),
            _TileRow(children: [
              StatTile(
                label: l10n.presentOfTotal(data.activeEmployees),
                value: '${data.presentToday}',
                color: AppTheme.present,
                icon: Icons.how_to_reg_outlined,
              ),
              StatTile(label: l10n.teamLate, value: '${data.lateToday}', color: AppTheme.late, icon: Icons.schedule),
              StatTile(label: l10n.teamNotYet, value: '${data.notInToday}', color: AppTheme.absent, icon: Icons.person_off_outlined),
            ]),
            if (data.onLeaveToday > 0 || data.offToday > 0) ...[
              const SizedBox(height: 8),
              _TileRow(children: [
                StatTile(label: l10n.teamOnLeave, value: '${data.onLeaveToday}', color: AppTheme.leave, icon: Icons.beach_access_outlined),
                StatTile(label: l10n.teamOff, value: '${data.offToday}', icon: Icons.weekend_outlined),
              ]),
            ],
            SectionHeader(l10n.thisMonth),
            _TileRow(children: [
              StatTile(label: l10n.summaryTotalHours, value: formatHours(data.monthHours), icon: Icons.timer_outlined),
              StatTile(label: l10n.summaryOvertime, value: formatHours(data.monthOvertime), color: AppTheme.halfDay, icon: Icons.more_time),
              StatTile(label: l10n.lateDays, value: '${data.monthLateDays}', color: AppTheme.late, icon: Icons.running_with_errors),
            ]),
            const SizedBox(height: 12),
            _PresenceTrend(points: data.presentByDay, max: data.activeEmployees),
            SectionHeader(
              l10n.waitingOnYou,
              trailing: data.pendingTotal > 0
                  ? TextButton(onPressed: widget.onOpenApprovals, child: Text(l10n.openApprovals))
                  : null,
            ),
            _TileRow(children: [
              StatTile(label: l10n.tabAttendance, value: '${data.pendingAttendance}', icon: Icons.fact_check_outlined, onTap: widget.onOpenApprovals),
              StatTile(label: l10n.tabLeave, value: '${data.pendingLeave}', icon: Icons.beach_access_outlined, onTap: widget.onOpenApprovals),
            ]),
            const SizedBox(height: 8),
            _TileRow(children: [
              StatTile(label: l10n.tabMaterials, value: '${data.pendingMaterials}', icon: Icons.inventory_2_outlined, onTap: widget.onOpenApprovals),
              StatTile(
                label: l10n.openSafetyIssues,
                value: '${data.activeIncidents}',
                color: data.activeIncidents > 0 ? AppTheme.absent : null,
                icon: Icons.health_and_safety_outlined,
                onTap: widget.onOpenApprovals,
              ),
            ]),
          ],
        ],
      ),
    );
  }
}

class _TileRow extends StatelessWidget {
  const _TileRow({required this.children});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final (i, child) in children.indexed) ...[
            if (i > 0) const SizedBox(width: 8),
            Expanded(child: child),
          ],
        ],
      ),
    );
  }
}

/// People present per day this month: one series in the brand hue, thin bars on a quiet
/// baseline, tap a bar for its value; the peak is labelled directly.
class _PresenceTrend extends StatelessWidget {
  const _PresenceTrend({required this.points, required this.max});

  final List<({DateTime day, int present})> points;
  final int max;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final top = math.max(1, math.max(max, points.fold<int>(0, (m, p) => math.max(m, p.present))));
    final peak = points.isEmpty ? null : points.reduce((a, b) => b.present > a.present ? b : a);
    const chartHeight = 96.0;
    return Card(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(l10n.presenceTrend, style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
            if (peak != null && peak.present > 0)
              Text(
                l10n.peakDay(peak.present, formatShortDay(peak.day)),
                style: theme.textTheme.labelSmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
              ),
            const SizedBox(height: 12),
            SizedBox(
              height: chartHeight,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  for (final p in points)
                    Expanded(
                      child: Tooltip(
                        message: '${formatShortDay(p.day)}: ${l10n.peopleCount(p.present)}',
                        triggerMode: TooltipTriggerMode.tap,
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 1),
                          child: Container(
                            height: p.present == 0 ? 2 : math.max(4, chartHeight * p.present / top),
                            decoration: BoxDecoration(
                              color: p.present == 0 ? AppTheme.line : AppTheme.brand,
                              borderRadius: const BorderRadius.vertical(top: Radius.circular(4)),
                            ),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
            const Divider(height: 1),
            const SizedBox(height: 4),
            if (points.isNotEmpty)
              Row(
                children: [
                  Text(formatShortDay(points.first.day), style: theme.textTheme.labelSmall),
                  const Spacer(),
                  Text(formatShortDay(points.last.day), style: theme.textTheme.labelSmall),
                ],
              ),
          ],
        ),
      ),
    );
  }
}

/// Who is in today (tap a location for Maps), who is away (approved leave, a holiday, their weekly
/// off) and who is expected but has not marked yet. A reviewer can mark the day for someone without
/// a working phone, or correct a marked day; either goes to another reviewer for approval.
class TeamTodayView extends StatefulWidget {
  const TeamTodayView({super.key});

  @override
  State<TeamTodayView> createState() => _TeamTodayViewState();
}

class _TeamTodayViewState extends State<TeamTodayView> {
  late final AppScope _scope = AppScope.of(context);
  TeamBoard? _data;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _scope.attendance.revision.addListener(_load);
    _load();
  }

  @override
  void dispose() {
    _scope.attendance.revision.removeListener(_load);
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final data = await _scope.team.today();
      if (mounted) setState(() => _data = data);
    } on Exception catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  /// The form bumps the attendance revision on success, which reloads this board.
  void _open(Widget screen) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => screen));

  /// Employee ids whose phone reset is being sent.
  final Set<String> _resetting = {};

  /// Frees the person's account from its locked phone after a confirmation.
  Future<void> _resetPhone(String employeeId, String name) async {
    final l10n = context.l10n;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.resetPhoneTitle(name)),
        content: Text(l10n.resetPhoneBody),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(l10n.cancel)),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(l10n.resetPhone)),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _resetting.add(employeeId));
    try {
      await _scope.team.resetPhone(employeeId);
      AppScope.showMessage(l10n.resetPhoneDone(name));
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _resetting.remove(employeeId));
    }
  }

  Widget _resetPhoneButton(String employeeId, String name) => IconButton(
        tooltip: context.l10n.resetPhone,
        visualDensity: VisualDensity.compact,
        onPressed: _resetting.contains(employeeId) ? null : () => _resetPhone(employeeId, name),
        icon: const Icon(Icons.phonelink_erase_outlined),
      );

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final data = _data;
    String nameOf(CrewMember m) => m.name.isEmpty ? l10n.employeeFallback : m.name;
    String detailOf(CrewMember m) => [m.code, m.position].where((s) => s.isNotEmpty).join('  |  ');
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
        children: [
          if (data == null && _error != null)
            ErrorRetry(message: describeError(l10n, _error!), onRetry: _load)
          else if (data == null)
            const Padding(padding: EdgeInsets.all(48), child: Center(child: CircularProgressIndicator()))
          else ...[
            _TileRow(children: [
              StatTile(
                label: l10n.teamCheckedIn,
                value: l10n.teamOfTotal(data.records.length, data.expected),
                color: AppTheme.present,
              ),
              StatTile(label: l10n.teamLate, value: '${data.lateCount}', color: AppTheme.late),
              StatTile(label: l10n.teamNotYet, value: '${data.missing.length}', color: AppTheme.absent),
            ]),
            SectionHeader(l10n.teamCheckedIn),
            if (data.records.isEmpty) EmptyState(icon: Icons.groups_outlined, message: l10n.nobodyCheckedIn),
            for (final record in data.records)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Card(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          [record.employeeName.isEmpty ? l10n.employeeFallback : record.employeeName, if (record.employeeCode.isNotEmpty) record.employeeCode]
                              .join('  |  '),
                          style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                        ),
                        const SizedBox(height: 8),
                        RecordDetails(record: record),
                        Wrap(
                          alignment: WrapAlignment.end,
                          children: [
                            if (record.employeeRef case final employeeId?)
                              TextButton.icon(
                                onPressed: _resetting.contains(employeeId)
                                    ? null
                                    : () => _resetPhone(
                                          employeeId,
                                          record.employeeName.isEmpty ? l10n.employeeFallback : record.employeeName,
                                        ),
                                icon: const Icon(Icons.phonelink_erase_outlined, size: 18),
                                label: Text(l10n.resetPhone),
                              ),
                            TextButton.icon(
                              onPressed: () => _open(TeamMarkScreen.correct(record: record)),
                              icon: const Icon(Icons.edit_calendar_outlined, size: 18),
                              label: Text(l10n.correctAttendance),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            SectionHeader(l10n.notCheckedInYet),
            if (data.missing.isEmpty)
              Padding(padding: const EdgeInsets.all(8), child: Text(l10n.everyoneCheckedIn))
            else
              _PeopleCard(
                people: data.missing,
                title: nameOf,
                subtitle: detailOf,
                trailing: (member) => Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    _resetPhoneButton(member.id, nameOf(member)),
                    TextButton(
                      style: TextButton.styleFrom(visualDensity: VisualDensity.compact),
                      onPressed: () => _open(TeamMarkScreen.mark(member: member)),
                      child: Text(l10n.markAttendance),
                    ),
                  ],
                ),
              ),
            if (data.onLeave.isNotEmpty) ...[
              SectionHeader(l10n.teamOnLeave),
              _PeopleCard(
                people: data.onLeave,
                icon: Icons.beach_access_outlined,
                trailing: (member) => _resetPhoneButton(member.id, nameOf(member)),
                title: nameOf,
                subtitle: (m) => [
                  leaveTypeLabel(l10n, m.leaveType ?? ''),
                  if (m.halfDay == 'first') l10n.halfDayFirstLabel,
                  if (m.halfDay == 'second') l10n.halfDaySecondLabel,
                ].join('  |  '),
              ),
            ],
            if (data.off.isNotEmpty) ...[
              SectionHeader(l10n.teamOff),
              _PeopleCard(
                people: data.off,
                icon: Icons.weekend_outlined,
                trailing: (member) => _resetPhoneButton(member.id, nameOf(member)),
                title: nameOf,
                subtitle: (m) => m.holiday != null ? l10n.teamHoliday(m.holiday!) : l10n.teamWeeklyOff,
              ),
            ],
          ],
        ],
      ),
    );
  }
}

class _PeopleCard extends StatelessWidget {
  const _PeopleCard({
    required this.people,
    required this.title,
    required this.subtitle,
    this.icon = Icons.person_outline,
    this.trailing,
  });

  final List<CrewMember> people;
  final String Function(CrewMember member) title;
  final String Function(CrewMember member) subtitle;
  final IconData icon;
  final Widget Function(CrewMember member)? trailing;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Column(
        children: [
          for (final (i, member) in people.indexed) ...[
            if (i > 0) const Divider(height: 1),
            ListTile(
              dense: true,
              leading: Icon(icon),
              title: Text(title(member)),
              subtitle: Text(subtitle(member)),
              trailing: trailing?.call(member),
            ),
          ],
        ],
      ),
    );
  }
}

class SiteReportsView extends StatelessWidget {
  const SiteReportsView({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final scope = AppScope.of(context);
    return PagedList<SiteReport>(
      load: (page) => scope.team.siteReports(page: page),
      emptyIcon: Icons.assignment_outlined,
      emptyText: l10n.noSiteReports,
      itemBuilder: (context, report) => _SiteReportCard(report: report),
    );
  }
}

class _SiteReportCard extends StatelessWidget {
  const _SiteReportCard({required this.report});

  final SiteReport report;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final muted = theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(report.project.isEmpty ? l10n.project : report.project,
                      style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
                ),
                StatusChip(label: formatHours(report.totalHours), color: AppTheme.halfDay, icon: Icons.timer_outlined),
              ],
            ),
            Text('${report.reportedBy}  |  ${formatDay(report.day)}', style: muted),
            const SizedBox(height: 10),
            for (final a in report.activities)
              Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Icon(Icons.check_circle_outline, size: 16, color: AppTheme.present),
                    const SizedBox(width: 8),
                    Expanded(child: Text('${a.description}  (${categoryLabel(l10n, a.category)}, ${formatHours(a.hours)})')),
                  ],
                ),
              ),
            for (final b in report.blockers)
              Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(Icons.block, size: 16, color: AppTheme.forSeverity(b.severity)),
                    const SizedBox(width: 8),
                    Expanded(child: Text('${b.description}  (${severityLabel(l10n, b.severity)})')),
                  ],
                ),
              ),
            if (report.nextSteps.isNotEmpty) ...[
              const SizedBox(height: 4),
              Text('${l10n.nextStepsLabel}: ${report.nextSteps.join('; ')}', style: muted),
            ],
            if (report.notes != null && report.notes!.isNotEmpty) Text(l10n.noteLabel(report.notes!), style: muted),
          ],
        ),
      ),
    );
  }
}
