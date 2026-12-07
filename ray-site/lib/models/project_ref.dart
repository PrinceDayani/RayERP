class ProjectRef {
  final String id;
  final String name;

  const ProjectRef({required this.id, required this.name});

  factory ProjectRef.fromJson(Map<String, dynamic> json) =>
      ProjectRef(id: json['_id'] as String, name: (json['name'] as String?) ?? '');
}

const activityCategories = ['construction', 'procurement', 'design', 'inspection', 'administrative', 'other'];
const blockerSeverities = ['low', 'medium', 'high', 'critical'];

class ReportActivity {
  final String description;
  final String category;
  final double hoursSpent;

  /// Free-text quantity, used when the work is not linked to a BOQ item.
  final String? quantityCompleted;

  /// Site-reported progress against an item of the project's BOQ.
  final String? boqId;
  final String? boqItemId;
  final double? quantityDone;
  final String? unit;

  const ReportActivity({
    required this.description,
    required this.category,
    required this.hoursSpent,
    this.quantityCompleted,
    this.boqId,
    this.boqItemId,
    this.quantityDone,
    this.unit,
  });

  factory ReportActivity.fromJson(Map<String, dynamic> json) => ReportActivity(
        description: (json['description'] ?? '').toString(),
        category: (json['category'] as String?) ?? 'other',
        hoursSpent: (json['hoursSpent'] as num?)?.toDouble() ?? 0,
        quantityCompleted: json['quantityCompleted'] as String?,
        boqId: json['boqId']?.toString(),
        boqItemId: json['boqItemId']?.toString(),
        quantityDone: (json['quantityDone'] as num?)?.toDouble(),
        unit: json['unit'] as String?,
      );

  Map<String, dynamic> toJson() => {
        'description': description,
        'category': category,
        'hoursSpent': hoursSpent,
        if (quantityCompleted != null && quantityCompleted!.isNotEmpty) 'quantityCompleted': quantityCompleted,
        if (boqId != null && boqItemId != null) ...{
          'boqId': boqId,
          'boqItemId': boqItemId,
          'quantityDone': ?quantityDone,
          'unit': ?unit,
        },
      };
}

class ReportBlocker {
  /// Set for a blocker already on the server, so an edit keeps its resolved state.
  final String? id;
  final String description;
  final String severity;
  final bool resolved;

  const ReportBlocker({this.id, required this.description, required this.severity, this.resolved = false});

  factory ReportBlocker.fromJson(Map<String, dynamic> json) => ReportBlocker(
        id: json['_id']?.toString(),
        description: (json['description'] ?? '').toString(),
        severity: (json['severity'] as String?) ?? 'medium',
        resolved: json['isResolved'] == true,
      );

  Map<String, dynamic> toJson() => {'_id': ?id, 'description': description, 'severity': severity};
}
