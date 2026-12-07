import 'attendance_record.dart';

String _nameOf(dynamic ref) => ref is Map<String, dynamic> ? (ref['name'] ?? '').toString() : '';

DateTime? _date(dynamic value) => value is String ? DateTime.parse(value).toLocal() : null;

class MaterialItem {
  final String name;
  final double quantity;
  final String? unit;

  const MaterialItem({required this.name, required this.quantity, this.unit});

  factory MaterialItem.fromJson(Map<String, dynamic> json) => MaterialItem(
        name: json['name'] as String,
        quantity: (json['quantity'] as num).toDouble(),
        unit: json['unit'] as String?,
      );

  Map<String, dynamic> toJson() => {'name': name, 'quantity': quantity, if (unit != null) 'unit': unit};

  String get label {
    final qty = quantity == quantity.roundToDouble() ? quantity.toInt().toString() : quantity.toString();
    return [qty, unit, name].where((part) => part != null && part.isNotEmpty).join(' ');
  }
}

class MaterialRequest {
  final String id;
  final String requestedBy;
  final String project;
  final List<MaterialItem> items;
  final DateTime? neededBy;
  final bool urgent;
  final String? notes;
  final String status;
  final String decidedBy;
  final String? decisionNote;
  final String? receivedNote;
  final DateTime createdAt;

  const MaterialRequest({
    required this.id,
    required this.requestedBy,
    required this.project,
    required this.items,
    required this.neededBy,
    required this.urgent,
    required this.notes,
    required this.status,
    required this.decidedBy,
    required this.decisionNote,
    this.receivedNote,
    required this.createdAt,
  });

  factory MaterialRequest.fromJson(Map<String, dynamic> json) => MaterialRequest(
        id: json['_id'] as String,
        requestedBy: _nameOf(json['requestedBy']),
        project: _nameOf(json['project']),
        items: (json['items'] as List).map((e) => MaterialItem.fromJson(e as Map<String, dynamic>)).toList(),
        neededBy: _date(json['neededBy']),
        urgent: json['priority'] == 'urgent',
        notes: json['notes'] as String?,
        status: (json['status'] as String?) ?? 'pending',
        decidedBy: _nameOf(json['decidedBy']),
        decisionNote: json['decisionNote'] as String?,
        receivedNote: json['receivedNote'] as String?,
        createdAt: _date(json['createdAt']) ?? DateTime.now(),
      );

  /// The requester may withdraw it until management decides.
  bool get cancellable => status == 'pending';

  /// The requester confirms delivery once it was approved or marked fulfilled.
  bool get receivable => status == 'approved' || status == 'fulfilled';
}

/// Statuses a reviewer can filter material requests by.
const materialReviewStatuses = ['pending', 'approved', 'fulfilled', 'received', 'rejected'];

const incidentCategories = ['hazard', 'near_miss', 'injury', 'property_damage', 'other'];
const incidentSeverities = ['low', 'medium', 'high', 'critical'];

class SafetyIncident {
  final String id;
  final String reportedBy;
  final String project;
  final String category;
  final String severity;
  final String description;
  final DateTime occurredAt;
  final AttendanceLocation? location;
  final String status;
  final String acknowledgedBy;
  final String resolvedBy;
  final String? resolutionNote;

  /// Photos attached on the server.
  final int photoCount;

  const SafetyIncident({
    required this.id,
    required this.reportedBy,
    required this.project,
    required this.category,
    required this.severity,
    required this.description,
    required this.occurredAt,
    required this.location,
    required this.status,
    required this.acknowledgedBy,
    required this.resolvedBy,
    required this.resolutionNote,
    this.photoCount = 0,
  });

  factory SafetyIncident.fromJson(Map<String, dynamic> json) {
    final location = json['location'];
    return SafetyIncident(
      id: json['_id'] as String,
      reportedBy: _nameOf(json['reportedBy']),
      project: _nameOf(json['project']),
      category: json['category'] as String,
      severity: json['severity'] as String,
      description: json['description'] as String,
      occurredAt: _date(json['occurredAt']) ?? DateTime.now(),
      location: location is Map<String, dynamic> ? AttendanceLocation.fromJson(location) : null,
      status: (json['status'] as String?) ?? 'open',
      acknowledgedBy: _nameOf(json['acknowledgedBy']),
      resolvedBy: _nameOf(json['resolvedBy']),
      resolutionNote: json['resolutionNote'] as String?,
      photoCount: (json['photos'] as List?)?.length ?? 0,
    );
  }

  bool get serious => severity == 'high' || severity == 'critical';

  /// Resolved by a leader, or closed by the safety team: nothing left to do from the app.
  bool get finished => status == 'resolved' || status == 'closed';
}

class Announcement {
  final String id;
  final String title;
  final String body;
  final bool forTeam;
  final String teamLeader;
  final String author;
  final DateTime createdAt;

  /// The server says whether the signed-in person may remove it (its author, or Root / admin).
  final bool canDelete;

  const Announcement({
    required this.id,
    required this.title,
    required this.body,
    required this.forTeam,
    required this.teamLeader,
    required this.author,
    required this.createdAt,
    this.canDelete = false,
  });

  factory Announcement.fromJson(Map<String, dynamic> json) => Announcement(
        id: json['_id'] as String,
        title: json['title'] as String,
        body: json['body'] as String,
        forTeam: json['audience'] == 'team',
        teamLeader: _nameOf(json['teamLeader']),
        author: _nameOf(json['createdBy']),
        createdAt: _date(json['createdAt']) ?? DateTime.now(),
        canDelete: json['canDelete'] == true,
      );
}

class TeamOption {
  final String userId;
  final String name;
  final int members;

  const TeamOption({required this.userId, required this.name, required this.members});

  factory TeamOption.fromJson(Map<String, dynamic> json) => TeamOption(
        userId: json['userId'] as String,
        name: json['name'] as String,
        members: (json['members'] as num).toInt(),
      );
}

class AppNotification {
  final String id;
  final String type;
  final String title;
  final String message;
  final bool read;
  final DateTime createdAt;

  /// What it is about (`metadata.kind`: leave, attendance, incident, material, announcement, ...)
  /// and that record's id, so a tap can open the matching screen.
  final String? kind;
  final String? refId;

  /// Addressed to a reviewer about someone else's request (`metadata.review`), not about their own.
  final bool forReview;

  const AppNotification({
    required this.id,
    required this.type,
    required this.title,
    required this.message,
    required this.read,
    required this.createdAt,
    this.kind,
    this.refId,
    this.forReview = false,
  });

  factory AppNotification.fromJson(Map<String, dynamic> json) {
    final metadata = json['metadata'];
    final meta = metadata is Map<String, dynamic> ? metadata : const <String, dynamic>{};
    return AppNotification(
      id: (json['_id'] ?? json['id']) as String,
      type: (json['type'] as String?) ?? 'info',
      title: (json['title'] as String?) ?? '',
      message: (json['message'] as String?) ?? '',
      read: json['read'] == true,
      createdAt: _date(json['createdAt']) ?? DateTime.now(),
      kind: meta['kind'] is String ? meta['kind'] as String : null,
      refId: meta['id'] is String ? meta['id'] as String : null,
      forReview: meta['review'] == true,
    );
  }
}

/// A page of a paginated list endpoint.
class Paged<T> {
  final List<T> items;
  final int page;
  final int total;
  final int limit;

  const Paged({required this.items, required this.page, required this.total, required this.limit});

  bool get hasMore => page * limit < total;

  static Paged<T> fromResponse<T>(Map<String, dynamic> data, T Function(Map<String, dynamic>) parse) {
    final pagination = data['pagination'] as Map<String, dynamic>;
    return Paged(
      items: (data['data'] as List).map((e) => parse(e as Map<String, dynamic>)).toList(),
      page: pagination['page'] as int,
      total: pagination['total'] as int,
      limit: pagination['limit'] as int,
    );
  }
}
