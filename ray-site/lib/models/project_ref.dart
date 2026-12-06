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

  const ReportActivity({required this.description, required this.category, required this.hoursSpent});

  Map<String, dynamic> toJson() => {'description': description, 'category': category, 'hoursSpent': hoursSpent};
}

class ReportBlocker {
  final String description;
  final String severity;

  const ReportBlocker({required this.description, required this.severity});

  Map<String, dynamic> toJson() => {'description': description, 'severity': severity};
}
