/// `YYYY-MM-DD` from the date's own fields (no time-zone conversion), as the API expects for days.
/// Calendar day of a server day value. Attendance days are midnight in the business timezone
/// (6 Dec in IST is 2026-12-05T18:30Z) and older records UTC midnight; 12 hours later is inside
/// the intended day for both, and for any zone between UTC-12 and UTC+12.
DateTime serverDay(String iso) {
  final shifted = DateTime.parse(iso).toUtc().add(const Duration(hours: 12));
  return DateTime.utc(shifted.year, shifted.month, shifted.day);
}

String isoDay(DateTime day) =>
    '${day.year.toString().padLeft(4, '0')}-${day.month.toString().padLeft(2, '0')}-${day.day.toString().padLeft(2, '0')}';

/// `8h 05m` style duration from decimal hours.
String formatHours(double hours) {
  final minutes = (hours * 60).round();
  return '${minutes ~/ 60}h ${(minutes % 60).toString().padLeft(2, '0')}m';
}
