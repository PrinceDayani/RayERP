import 'attendance_record.dart';

class TeamMember {
  final String name;
  final String code;
  final String position;

  const TeamMember({required this.name, required this.code, required this.position});

  factory TeamMember.fromJson(Map<String, dynamic> json) => TeamMember(
        name: '${json['firstName'] ?? ''} ${json['lastName'] ?? ''}'.trim(),
        code: (json['employeeId'] ?? '').toString(),
        position: (json['position'] ?? '').toString(),
      );
}

class TeamToday {
  final List<AttendanceRecord> records;
  final List<TeamMember> missing;
  final int totalActive;

  const TeamToday({required this.records, required this.missing, required this.totalActive});

  factory TeamToday.fromJson(Map<String, dynamic> json) => TeamToday(
        records: (json['records'] as List).map((e) => AttendanceRecord.fromJson(e as Map<String, dynamic>)).toList(),
        missing: (json['missing'] as List).map((e) => TeamMember.fromJson(e as Map<String, dynamic>)).toList(),
        totalActive: (json['totalActive'] as num).toInt(),
      );

  int get lateCount => records.where((r) => r.status == 'late').length;
}
