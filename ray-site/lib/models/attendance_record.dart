import '../config/work_rules.dart';
import '../utils/dates.dart';

enum MarkKind { checkIn, checkOut }

class AttendanceLocation {
  final double lat;
  final double lng;
  final double? accuracy;
  final String? address;
  final bool isMocked;

  /// Set by the server when the employee's work location has a geofence: metres from its centre,
  /// and whether the fix was outside it. Never sent by the app.
  final int? distanceMeters;
  final bool outsideGeofence;

  const AttendanceLocation({
    required this.lat,
    required this.lng,
    this.accuracy,
    this.address,
    this.isMocked = false,
    this.distanceMeters,
    this.outsideGeofence = false,
  });

  factory AttendanceLocation.fromJson(Map<String, dynamic> json) => AttendanceLocation(
        lat: (json['lat'] as num).toDouble(),
        lng: (json['lng'] as num).toDouble(),
        accuracy: (json['accuracy'] as num?)?.toDouble(),
        address: json['address'] as String?,
        isMocked: json['isMocked'] == true,
        distanceMeters: (json['distanceMeters'] as num?)?.round(),
        outsideGeofence: json['outsideGeofence'] == true,
      );

  Map<String, dynamic> toRequestJson() => {
        'lat': lat,
        'lng': lng,
        if (accuracy != null) 'accuracy': accuracy,
        if (address != null) 'address': address,
        'isMocked': isMocked,
      };

  String get coordinates => '${lat.toStringAsFixed(6)}, ${lng.toStringAsFixed(6)}';

  String get accuracyLabel => accuracy == null ? '' : '±${accuracy!.round()} m';

  /// Google's documented cross-platform Maps URL: opens the Maps app when installed, else the browser.
  String get mapsUrl =>
      'https://www.google.com/maps/search/?api=1&query=${lat.toStringAsFixed(6)},${lng.toStringAsFixed(6)}';
}

/// One stored attendance photo: a check-in or check-out photo, or an extra site photo ([photoId] set).
class AttendancePhoto {
  final String attendanceId;
  final MarkKind kind;
  final String? photoId;
  final DateTime at;
  final DateTime day;
  final String personName;

  const AttendancePhoto({
    required this.attendanceId,
    required this.kind,
    this.photoId,
    required this.at,
    required this.day,
    required this.personName,
  });

  String get key => '$attendanceId-${photoId ?? kind.name}';

  /// The API path of the photo itself.
  String get path => photoId != null
      ? '/attendance/$attendanceId/site-photos/$photoId'
      : '/attendance/$attendanceId/photo/${kind == MarkKind.checkIn ? 'checkin' : 'checkout'}';

  static MarkKind kindFrom(Object? value) => value == 'checkout' ? MarkKind.checkOut : MarkKind.checkIn;
}

/// A page of the photo gallery, newest day first.
class AttendancePhotoPage {
  final List<AttendancePhoto> photos;

  /// Days the server keeps photos for.
  final int retentionDays;
  final bool hasMore;

  const AttendancePhotoPage({required this.photos, required this.retentionDays, required this.hasMore});

  factory AttendancePhotoPage.fromJson(Map<String, dynamic> json) {
    final pagination = json['pagination'] as Map<String, dynamic>;
    return AttendancePhotoPage(
      photos: [
        for (final record in (json['data'] as List).cast<Map<String, dynamic>>())
          for (final photo in (record['photos'] as List).cast<Map<String, dynamic>>())
            AttendancePhoto(
              attendanceId: record['attendanceId'] as String,
              kind: AttendancePhoto.kindFrom(photo['kind']),
              photoId: photo['photoId'] as String?,
              at: DateTime.parse((photo['at'] ?? record['date']) as String).toLocal(),
              day: serverDay(record['date'] as String),
              personName: switch (record['employee']) {
                final Map<String, dynamic> e => '${e['firstName'] ?? ''} ${e['lastName'] ?? ''}'.trim(),
                _ => '',
              },
            ),
      ],
      retentionDays: (json['retentionDays'] as num).toInt(),
      hasMore: (pagination['page'] as int) < (pagination['pages'] as int),
    );
  }
}

class AttendanceRecord {
  final String id;

  /// Calendar day of the record. The server stores it as UTC midnight of that day,
  /// so it is kept in UTC: converting to local time would shift it to the previous day west of GMT.
  final DateTime day;
  final DateTime checkIn;
  final DateTime? checkOut;
  final double totalHours;
  final String status;
  final String approvalStatus;
  final String? rejectionReason;
  final String? notes;
  final AttendanceLocation? checkInLocation;
  final AttendanceLocation? checkOutLocation;
  final bool capturedOffline;
  final String employeeName;
  final String employeeCode;

  /// The employee record's id, when the server sent the employee populated (team views).
  final String? employeeRef;

  /// A stamped photo was uploaded with the check-in / check-out (approvers can open it).
  final bool hasCheckInPhoto;
  final bool hasCheckOutPhoto;

  /// Extra site photos added after the check-in/out.
  final List<({String id, MarkKind kind, DateTime at})> sitePhotos;

  /// The keys the check-in and check-out were sent with; more site photos are added under them.
  final String? checkInRequestId;
  final String? checkOutRequestId;

  const AttendanceRecord({
    required this.id,
    required this.day,
    required this.checkIn,
    this.checkOut,
    required this.totalHours,
    required this.status,
    required this.approvalStatus,
    this.rejectionReason,
    this.notes,
    this.checkInLocation,
    this.checkOutLocation,
    this.capturedOffline = false,
    this.employeeName = '',
    this.employeeCode = '',
    this.employeeRef,
    this.hasCheckInPhoto = false,
    this.hasCheckOutPhoto = false,
    this.sitePhotos = const [],
    this.checkInRequestId,
    this.checkOutRequestId,
  });

  factory AttendanceRecord.fromJson(Map<String, dynamic> json) {
    final employee = json['employee'];
    final hasEmployee = employee is Map<String, dynamic>;
    final location = json['checkInLocation'];
    final outLocation = json['checkOutLocation'];
    final notes = (json['notes'] as String?)?.trim();
    return AttendanceRecord(
      id: json['_id'] as String,
      day: serverDay(json['date'] as String),
      checkIn: DateTime.parse(json['checkIn'] as String).toLocal(),
      checkOut: json['checkOut'] == null ? null : DateTime.parse(json['checkOut'] as String).toLocal(),
      totalHours: (json['totalHours'] as num?)?.toDouble() ?? 0,
      status: (json['status'] as String?) ?? 'present',
      approvalStatus: (json['approvalStatus'] as String?) ?? 'pending',
      rejectionReason: json['rejectionReason'] as String?,
      notes: notes == null || notes.isEmpty ? null : notes,
      checkInLocation: location is Map<String, dynamic> ? AttendanceLocation.fromJson(location) : null,
      checkOutLocation: outLocation is Map<String, dynamic> ? AttendanceLocation.fromJson(outLocation) : null,
      capturedOffline: json['capturedOffline'] == true,
      employeeName: hasEmployee
          ? '${employee['firstName'] ?? ''} ${employee['lastName'] ?? ''}'.trim()
          : '',
      employeeCode: hasEmployee ? (employee['employeeId'] ?? '').toString() : '',
      employeeRef: hasEmployee ? employee['_id'] as String? : null,
      hasCheckInPhoto: json['checkInPhoto'] is String,
      hasCheckOutPhoto: json['checkOutPhoto'] is String,
      sitePhotos: [
        for (final photo in (json['sitePhotos'] as List? ?? const []))
          if (photo is Map && photo['photoId'] is String)
            (
              id: photo['photoId'] as String,
              kind: AttendancePhoto.kindFrom(photo['kind']),
              at: DateTime.parse((photo['uploadedAt'] ?? json['checkIn']) as String).toLocal(),
            ),
      ],
      checkInRequestId: json['checkInRequestId'] as String?,
      checkOutRequestId: json['checkOutRequestId'] as String?,
    );
  }

  List<String> get sitePhotoIds => [for (final photo in sitePhotos) photo.id];

  /// Every photo of the day, in the order they were taken; [personName] when the server did not
  /// send the employee (the user's own records).
  List<AttendancePhoto> photos(String personName) {
    AttendancePhoto photo(MarkKind kind, DateTime at, [String? photoId]) => AttendancePhoto(
          attendanceId: id,
          kind: kind,
          photoId: photoId,
          at: at,
          day: day,
          personName: employeeName.isEmpty ? personName : employeeName,
        );
    return [
      if (hasCheckInPhoto) photo(MarkKind.checkIn, checkIn),
      for (final extra in sitePhotos) photo(extra.kind, extra.at, extra.id),
      if (hasCheckOutPhoto) photo(MarkKind.checkOut, checkOut ?? checkIn),
    ];
  }

  bool get isCheckedOut => checkOut != null;

  bool get isRejected => approvalStatus == 'rejected';

  bool get isPending => approvalStatus == 'pending';

  double get overtimeHours => totalHours > standardDayHours ? totalHours - standardDayHours : 0;
}

/// Month totals for the employee's own view. Mirrors GET /attendance/stats (late and half-day
/// count as present) but leaves out rejected records, which never became attendance.
class MonthSummary {
  final int presentDays;
  final int lateDays;
  final int halfDays;
  final int pendingCount;
  final int rejectedCount;
  final double totalHours;
  final double overtimeHours;
  final int countedRecords;

  const MonthSummary({
    required this.presentDays,
    required this.lateDays,
    required this.halfDays,
    required this.pendingCount,
    required this.rejectedCount,
    required this.totalHours,
    required this.overtimeHours,
    required this.countedRecords,
  });

  factory MonthSummary.from(List<AttendanceRecord> records) {
    final counted = records.where((r) => !r.isRejected).toList();
    return MonthSummary(
      presentDays: counted.where((r) => const {'present', 'late', 'half-day'}.contains(r.status)).length,
      lateDays: counted.where((r) => r.status == 'late').length,
      halfDays: counted.where((r) => r.status == 'half-day').length,
      pendingCount: records.where((r) => r.isPending).length,
      rejectedCount: records.length - counted.length,
      totalHours: counted.fold(0, (sum, r) => sum + r.totalHours),
      overtimeHours: counted.fold(0, (sum, r) => sum + r.overtimeHours),
      countedRecords: counted.length,
    );
  }

  double get averageHours => countedRecords == 0 ? 0 : totalHours / countedRecords;
}
