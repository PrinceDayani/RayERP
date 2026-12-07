import '../utils/dates.dart';
import 'project_ref.dart';

/// Vocabularies of the site diary, matching the server's DailyReport model.
const weatherConditions = ['clear', 'cloudy', 'rain', 'heavy-rain', 'other'];
const manpowerTrades = ['mason', 'carpenter', 'bar-bender', 'helper', 'operator', 'supervisor', 'engineer', 'other'];
const hindranceCauses = ['client', 'weather', 'material', 'labour', 'equipment', 'design', 'other'];

/// Photos a report can hold on the server.
const maxReportPhotos = 5;

String? _string(dynamic value) => value is String && value.isNotEmpty ? value : null;

double _number(dynamic value) => value is num ? value.toDouble() : 0;

List<Map<String, dynamic>> _maps(dynamic value) =>
    value is List ? value.whereType<Map<String, dynamic>>().toList() : const [];

/// The project's report template: custom fields to fill in and what a report must contain.
class ReportTemplate {
  final int version;
  final List<TemplateField> fields;
  final List<String> requiredActivityCategories;
  final bool requireBlockers;
  final bool requireNextSteps;
  final bool requireFinancials;

  const ReportTemplate({
    required this.version,
    required this.fields,
    required this.requiredActivityCategories,
    required this.requireBlockers,
    required this.requireNextSteps,
    required this.requireFinancials,
  });

  factory ReportTemplate.fromJson(Map<String, dynamic> json) => ReportTemplate(
        version: (json['version'] as num?)?.toInt() ?? 0,
        fields: _maps(json['customFields']).map(TemplateField.fromJson).toList(),
        requiredActivityCategories: ((json['requiredActivityCategories'] as List?) ?? const []).cast<String>(),
        requireBlockers: json['requireBlockers'] == true,
        requireNextSteps: json['requireNextSteps'] == true,
        requireFinancials: json['requireFinancials'] == true,
      );

  /// Required work categories the [activities] do not cover yet.
  List<String> missingCategories(Iterable<ReportActivity> activities) {
    final present = activities.map((a) => a.category).toSet();
    return requiredActivityCategories.where((c) => !present.contains(c)).toList();
  }
}

class TemplateField {
  final String key;
  final String label;

  /// text, number, select, date or photo.
  final String type;
  final List<String> options;
  final bool required;
  final String? helpText;

  const TemplateField({
    required this.key,
    required this.label,
    required this.type,
    required this.options,
    required this.required,
    this.helpText,
  });

  factory TemplateField.fromJson(Map<String, dynamic> json) => TemplateField(
        key: json['key'] as String,
        label: (json['label'] as String?) ?? json['key'] as String,
        type: (json['type'] as String?) ?? 'text',
        options: ((json['options'] as List?) ?? const []).map((o) => o.toString()).toList(),
        required: json['required'] == true,
        helpText: _string(json['helpText']),
      );
}

class ManpowerEntry {
  final String trade;
  final int ownCount;
  final int subcontractorCount;

  const ManpowerEntry({required this.trade, required this.ownCount, required this.subcontractorCount});

  factory ManpowerEntry.fromJson(Map<String, dynamic> json) => ManpowerEntry(
        trade: (json['trade'] as String?) ?? 'other',
        ownCount: (json['ownCount'] as num?)?.toInt() ?? 0,
        subcontractorCount: (json['subcontractorCount'] as num?)?.toInt() ?? 0,
      );

  Map<String, dynamic> toJson() => {'trade': trade, 'ownCount': ownCount, 'subcontractorCount': subcontractorCount};
}

class EquipmentEntry {
  final String name;
  final double workingHours;
  final double idleHours;

  const EquipmentEntry({required this.name, required this.workingHours, required this.idleHours});

  factory EquipmentEntry.fromJson(Map<String, dynamic> json) => EquipmentEntry(
        name: (json['name'] ?? '').toString(),
        workingHours: _number(json['workingHours']),
        idleHours: _number(json['idleHours']),
      );

  Map<String, dynamic> toJson() => {'name': name, 'workingHours': workingHours, 'idleHours': idleHours};
}

class MaterialEntry {
  final String item;
  final double quantity;
  final String unit;

  const MaterialEntry({required this.item, required this.quantity, required this.unit});

  factory MaterialEntry.fromJson(Map<String, dynamic> json) => MaterialEntry(
        item: (json['item'] ?? '').toString(),
        quantity: _number(json['quantity']),
        unit: (json['unit'] ?? '').toString(),
      );

  Map<String, dynamic> toJson() => {'item': item, 'quantity': quantity, 'unit': unit};
}

class HindranceEntry {
  final String description;

  /// 24-hour `HH:mm` within the report day.
  final String fromTime;
  final String toTime;
  final String cause;

  const HindranceEntry({required this.description, required this.fromTime, required this.toTime, required this.cause});

  factory HindranceEntry.fromJson(Map<String, dynamic> json) => HindranceEntry(
        description: (json['description'] ?? '').toString(),
        fromTime: (json['fromTime'] ?? '').toString(),
        toTime: (json['toTime'] ?? '').toString(),
        cause: (json['cause'] as String?) ?? 'other',
      );

  Map<String, dynamic> toJson() => {'description': description, 'fromTime': fromTime, 'toTime': toTime, 'cause': cause};
}

class ReportFinancials {
  final double paymentsProcessed;
  final double invoicesReceived;
  final String? vendor;
  final String? paymentReference;

  const ReportFinancials({
    required this.paymentsProcessed,
    required this.invoicesReceived,
    this.vendor,
    this.paymentReference,
  });

  factory ReportFinancials.fromJson(Map<String, dynamic> json) => ReportFinancials(
        paymentsProcessed: _number(json['paymentsProcessed']),
        invoicesReceived: _number(json['invoicesReceived']),
        vendor: _string(json['vendor']),
        paymentReference: _string(json['paymentReference']),
      );

  Map<String, dynamic> toJson() => {
        'paymentsProcessed': paymentsProcessed,
        'invoicesReceived': invoicesReceived,
        'vendor': ?vendor,
        'paymentReference': ?paymentReference,
      };
}

/// A photo stored with a report on the server.
class ReportPhotoRef {
  final String id;
  final DateTime? takenAt;
  final double? lat;
  final double? lng;
  final DateTime? uploadedAt;

  const ReportPhotoRef({required this.id, this.takenAt, this.lat, this.lng, this.uploadedAt});

  factory ReportPhotoRef.fromJson(Map<String, dynamic> json) => ReportPhotoRef(
        id: json['_id'].toString(),
        takenAt: json['takenAt'] is String ? DateTime.parse(json['takenAt'] as String).toLocal() : null,
        lat: (json['lat'] as num?)?.toDouble(),
        lng: (json['lng'] as num?)?.toDouble(),
        uploadedAt: json['uploadedAt'] is String ? DateTime.parse(json['uploadedAt'] as String).toLocal() : null,
      );
}

/// An item of the project's active BOQ that site progress can be reported against.
class BoqItemRef {
  final String boqId;
  final String itemId;
  final String code;
  final String description;
  final String unit;

  const BoqItemRef({
    required this.boqId,
    required this.itemId,
    required this.code,
    required this.description,
    required this.unit,
  });

  factory BoqItemRef.fromJson(String boqId, Map<String, dynamic> json) => BoqItemRef(
        boqId: boqId,
        itemId: json['_id'].toString(),
        code: (json['itemCode'] ?? '').toString(),
        description: (json['description'] ?? '').toString(),
        unit: (json['unit'] ?? '').toString(),
      );

  Map<String, dynamic> toJson() =>
      {'boqId': boqId, '_id': itemId, 'itemCode': code, 'description': description, 'unit': unit};

  String get label => code.isEmpty ? description : '$code  $description';
}

/// One of the user's own daily reports as the server has it.
class DailyReport {
  final String id;
  final String projectId;
  final String projectName;

  /// The report's calendar day (local date, no time).
  final DateTime day;
  final String status;
  final String acknowledgedBy;
  final List<ReportActivity> activities;
  final List<ReportBlocker> blockers;
  final List<String> nextSteps;
  final String? notes;
  final String? weather;
  final String? weatherRemarks;
  final List<ManpowerEntry> manpower;
  final List<EquipmentEntry> equipment;
  final List<MaterialEntry> materialsReceived;
  final List<MaterialEntry> materialsConsumed;
  final List<HindranceEntry> hindrances;
  final String? safetyObservations;
  final ReportFinancials? financials;
  final Map<String, dynamic> customFieldValues;
  final List<ReportPhotoRef> photos;

  const DailyReport({
    required this.id,
    required this.projectId,
    required this.projectName,
    required this.day,
    required this.status,
    required this.acknowledgedBy,
    required this.activities,
    required this.blockers,
    required this.nextSteps,
    required this.notes,
    required this.weather,
    required this.weatherRemarks,
    required this.manpower,
    required this.equipment,
    required this.materialsReceived,
    required this.materialsConsumed,
    required this.hindrances,
    required this.safetyObservations,
    required this.financials,
    required this.customFieldValues,
    required this.photos,
  });

  factory DailyReport.fromJson(Map<String, dynamic> json) {
    final project = json['project'];
    final weather = json['weather'];
    final acknowledgedBy = json['acknowledgedBy'];
    final custom = json['customFieldValues'];
    final financials = json['financials'];
    final day = serverDay(json['reportDate'] as String);
    return DailyReport(
      id: json['_id'] as String,
      projectId: project is Map<String, dynamic> ? project['_id'].toString() : project.toString(),
      projectName: project is Map<String, dynamic> ? (project['name'] ?? '').toString() : '',
      day: DateTime(day.year, day.month, day.day),
      status: (json['status'] as String?) ?? 'submitted',
      acknowledgedBy: acknowledgedBy is Map<String, dynamic> ? (acknowledgedBy['name'] ?? '').toString() : '',
      activities: _maps(json['activities']).map(ReportActivity.fromJson).toList(),
      blockers: _maps(json['blockers']).map(ReportBlocker.fromJson).toList(),
      nextSteps: ((json['nextSteps'] as List?) ?? const []).map((s) => s.toString()).toList(),
      notes: _string(json['notes']),
      weather: weather is Map<String, dynamic> ? _string(weather['condition']) : null,
      weatherRemarks: weather is Map<String, dynamic> ? _string(weather['remarks']) : null,
      manpower: _maps(json['manpower']).map(ManpowerEntry.fromJson).toList(),
      equipment: _maps(json['equipmentOnSite']).map(EquipmentEntry.fromJson).toList(),
      materialsReceived: _maps(json['materialsReceived']).map(MaterialEntry.fromJson).toList(),
      materialsConsumed: _maps(json['materialsConsumed']).map(MaterialEntry.fromJson).toList(),
      hindrances: _maps(json['hindrances']).map(HindranceEntry.fromJson).toList(),
      safetyObservations: _string(json['safetyObservations']),
      financials: financials is Map<String, dynamic> ? ReportFinancials.fromJson(financials) : null,
      customFieldValues: custom is Map<String, dynamic> ? custom : const {},
      photos: _maps(json['photos']).map(ReportPhotoRef.fromJson).toList(),
    );
  }

  /// The reporter can still change it: a manager has not acknowledged it.
  bool get editable => status != 'acknowledged';

  double get totalHours => activities.fold(0, (sum, a) => sum + a.hoursSpent);

  int get workers => manpower.fold(0, (sum, m) => sum + m.ownCount + m.subcontractorCount);
}

/// What the form sends when creating or updating a report.
class DailyReportInput {
  final DateTime day;
  final List<ReportActivity> activities;
  final List<ReportBlocker> blockers;
  final List<String> nextSteps;
  final String notes;
  final String? weather;
  final String weatherRemarks;
  final List<ManpowerEntry> manpower;
  final List<EquipmentEntry> equipment;
  final List<MaterialEntry> materialsReceived;
  final List<MaterialEntry> materialsConsumed;
  final List<HindranceEntry> hindrances;
  final String safetyObservations;
  final ReportFinancials? financials;

  /// Values of the template's custom fields; null when the project has no template fields.
  final Map<String, dynamic>? customFieldValues;

  const DailyReportInput({
    required this.day,
    required this.activities,
    required this.blockers,
    required this.nextSteps,
    required this.notes,
    required this.weather,
    required this.weatherRemarks,
    required this.manpower,
    required this.equipment,
    required this.materialsReceived,
    required this.materialsConsumed,
    required this.hindrances,
    required this.safetyObservations,
    required this.financials,
    required this.customFieldValues,
  });

  /// Every field is sent, empty ones included, so an edit can also clear them.
  Map<String, dynamic> toJson() => {
        'reportDate': isoDay(day),
        'reportType': 'daily',
        'status': 'submitted',
        'activities': [for (final a in activities) a.toJson()],
        'blockers': [for (final b in blockers) b.toJson()],
        'nextSteps': nextSteps,
        'notes': notes,
        'weather': weather == null ? null : {'condition': weather, if (weatherRemarks.isNotEmpty) 'remarks': weatherRemarks},
        'manpower': [for (final m in manpower) m.toJson()],
        'equipmentOnSite': [for (final e in equipment) e.toJson()],
        'materialsReceived': [for (final m in materialsReceived) m.toJson()],
        'materialsConsumed': [for (final m in materialsConsumed) m.toJson()],
        'hindrances': [for (final h in hindrances) h.toJson()],
        'safetyObservations': safetyObservations,
        'financials': ?financials?.toJson(),
        'customFieldValues': ?customFieldValues,
      };
}
