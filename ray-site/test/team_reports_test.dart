import 'package:flutter_test/flutter_test.dart';
import 'package:ray_site/models/role.dart';
import 'package:ray_site/models/team_reports.dart';
import 'package:ray_site/services/team_month_report.dart';

Map<String, dynamic> rec(String employee, String date, double hours, String status, String approval) => {
      'employee': employee,
      'date': '${date}T00:00:00.000Z',
      'checkIn': '${date}T03:30:00.000Z',
      'checkOut': '${date}T13:30:00.000Z',
      'totalHours': hours,
      'status': status,
      'approvalStatus': approval,
    };

final sheet = Timesheet.fromJson({
  'month': '2026-12-01T00:00:00.000Z',
  'employees': [
    {'_id': 'e1', 'firstName': 'Test', 'lastName': 'User', 'employeeId': 'EMP0001', 'position': 'Site Staff', 'tier': 'team_member'},
    {'_id': 'e3', 'firstName': 'Test', 'lastName': 'Leader', 'employeeId': 'EMP0003', 'position': 'Lead', 'tier': 'team_leader'},
  ],
  'records': [
    rec('e1', '2026-12-01', 10, 'present', 'approved'),
    rec('e1', '2026-12-02', 8, 'late', 'pending'),
    rec('e1', '2026-12-03', 12, 'present', 'rejected'),
    rec('e3', '2026-12-01', 9.5, 'present', 'approved'),
  ],
});

void main() {
  test('timesheet groups records per person and day', () {
    expect(sheet.daysInMonth, 31);
    expect(sheet.people.map((p) => p.name), ['Test User', 'Test Leader']);
    expect(sheet.cells['e1']![2]!.status, 'late');
    expect(sheet.cells['e3']![1]!.totalHours, 9.5);
  });

  test('person totals skip rejected days; overtime is beyond 9 h', () {
    final s = sheet.summaryFor('e1');
    expect(s.presentDays, 2);
    expect(s.lateDays, 1);
    expect(s.hours, 18);
    expect(s.overtime, 1);
  });

  test('team CSV codes mark late, pending and rejected days', () {
    expect(TeamMonthReport.code(sheet.cells['e1']![1]), 'P');
    expect(TeamMonthReport.code(sheet.cells['e1']![2]), 'L*');
    expect(TeamMonthReport.code(sheet.cells['e1']![3]), 'x');
    final lines = TeamMonthReport(sheet).toCsv().split('\r\n');
    expect(lines.first, startsWith('﻿Name,Employee ID,Present days,Late days,Hours,Overtime hours,1,2,3'));
    expect(lines[1], startsWith('Test User,EMP0001,2,1,18.00,1.00,P,L*,x,'));
  });

  test('dashboard parses today, month trend and pending work', () {
    final d = Dashboard.fromJson({
      'today': {'activeEmployees': 4, 'present': 3, 'late': 1, 'notIn': 1},
      'month': {
        'totalHours': 120.5,
        'overtimeHours': 6,
        'lateDays': 2,
        'presentByDay': [
          {'day': '2026-12-01', 'present': 3},
          {'day': '2026-12-02', 'present': 4},
        ],
      },
      'pending': {'attendance': 2, 'leave': 1, 'materials': 0, 'incidents': 1},
    });
    expect(d.presentToday, 3);
    expect(d.presentByDay.last.present, 4);
    expect(d.pendingTotal, 4);
  });

  test('role defaults to personal tabs until known', () {
    expect(MyRole.unknown.isApprover, isFalse);
    final role = MyRole.fromJson({'tier': 'team_leader', 'hasEmployee': true, 'isManagement': false, 'isApprover': true, 'reportsTo': 'Test Manager'});
    expect(role.isApprover, isTrue);
    expect(role.reportsTo, 'Test Manager');
  });
}
