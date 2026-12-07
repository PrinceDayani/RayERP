import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart' show XFile;

import '../app_scope.dart';
import '../l10n/l10n.dart';
import '../models/attendance_record.dart';
import '../models/daily_report.dart';
import '../models/project_ref.dart';
import '../services/api_client.dart';
import '../services/attendance_service.dart';
import '../services/form_drafts.dart';
import '../services/geo_stamp.dart';
import '../services/site_photo_queue.dart';
import '../utils/dates.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';
import '../widgets/site_form_widgets.dart';
import 'my_reports_screen.dart';
import 'stamped_photo_screen.dart';

String categoryLabel(AppLocalizations l10n, String category) => switch (category) {
      'construction' => l10n.catConstruction,
      'procurement' => l10n.catProcurement,
      'design' => l10n.catDesign,
      'inspection' => l10n.catInspection,
      'administrative' => l10n.catAdministrative,
      _ => l10n.catOther,
    };

String severityLabel(AppLocalizations l10n, String severity) => switch (severity) {
      'low' => l10n.sevLow,
      'high' => l10n.sevHigh,
      'critical' => l10n.sevCritical,
      _ => l10n.sevMedium,
    };

String weatherLabel(AppLocalizations l10n, String weather) => switch (weather) {
      'clear' => l10n.weatherClear,
      'cloudy' => l10n.weatherCloudy,
      'rain' => l10n.weatherRain,
      'heavy-rain' => l10n.weatherHeavyRain,
      _ => l10n.catOther,
    };

String tradeLabel(AppLocalizations l10n, String trade) => switch (trade) {
      'mason' => l10n.tradeMason,
      'carpenter' => l10n.tradeCarpenter,
      'bar-bender' => l10n.tradeBarBender,
      'helper' => l10n.tradeHelper,
      'operator' => l10n.tradeOperator,
      'supervisor' => l10n.tradeSupervisor,
      'engineer' => l10n.tradeEngineer,
      _ => l10n.catOther,
    };

String causeLabel(AppLocalizations l10n, String cause) => switch (cause) {
      'client' => l10n.causeClient,
      'weather' => l10n.causeWeather,
      'material' => l10n.causeMaterial,
      'labour' => l10n.causeLabour,
      'equipment' => l10n.causeEquipment,
      'design' => l10n.causeDesign,
      _ => l10n.catOther,
    };

/// A quantity without a trailing ".0".
String plainNumber(double value) => value == value.roundToDouble() ? value.toInt().toString() : value.toString();

/// 24-hour `HH:mm`, as the server stores times within the report day.
String clockText(TimeOfDay time) =>
    '${time.hour.toString().padLeft(2, '0')}:${time.minute.toString().padLeft(2, '0')}';

TimeOfDay? parseClock(String? text) {
  final match = RegExp(r'^([01]\d|2[0-3]):([0-5]\d)$').firstMatch(text ?? '');
  return match == null ? null : TimeOfDay(hour: int.parse(match[1]!), minute: int.parse(match[2]!));
}

List<Map<String, dynamic>> _maps(dynamic value) =>
    value is List ? value.whereType<Map<String, dynamic>>().toList() : const [];

String _text(dynamic value) => value == null ? '' : value.toString();

/// One entry of a repeating group of the form; owns its text controllers.
abstract class _Row {
  void dispose();
}

class _ActivityRow extends _Row {
  final description = TextEditingController();
  final hours = TextEditingController();

  /// Free-text quantity, or the quantity done against [boqItemId] when linked.
  final quantity = TextEditingController();
  String category = activityCategories.first;
  String? boqId;
  String? boqItemId;
  String? boqUnit;
  String? boqLabel;

  _ActivityRow();

  factory _ActivityRow.from(ReportActivity a) {
    final row = _ActivityRow()
      ..description.text = a.description
      ..hours.text = plainNumber(a.hoursSpent)
      ..category = activityCategories.contains(a.category) ? a.category : 'other'
      ..boqId = a.boqId
      ..boqItemId = a.boqItemId
      ..boqUnit = a.unit;
    row.quantity.text =
        a.boqId != null ? (a.quantityDone == null ? '' : plainNumber(a.quantityDone!)) : (a.quantityCompleted ?? '');
    return row;
  }

  factory _ActivityRow.fromDraft(Map<String, dynamic> json) => _ActivityRow()
    ..description.text = _text(json['description'])
    ..hours.text = _text(json['hours'])
    ..quantity.text = _text(json['quantity'])
    ..category = activityCategories.contains(json['category']) ? json['category'] as String : 'construction'
    ..boqId = json['boqId'] as String?
    ..boqItemId = json['boqItemId'] as String?
    ..boqUnit = json['boqUnit'] as String?
    ..boqLabel = json['boqLabel'] as String?;

  Map<String, dynamic> toDraft() => {
        'description': description.text,
        'hours': hours.text,
        'quantity': quantity.text,
        'category': category,
        'boqId': ?boqId,
        'boqItemId': ?boqItemId,
        'boqUnit': ?boqUnit,
        'boqLabel': ?boqLabel,
      };

  bool get linked => boqId != null && boqItemId != null;

  void link(BoqItemRef? item) {
    boqId = item?.boqId;
    boqItemId = item?.itemId;
    boqUnit = item?.unit;
    boqLabel = item?.label;
  }

  ReportActivity toActivity() {
    final qty = quantity.text.trim();
    return ReportActivity(
      description: description.text.trim(),
      category: category,
      hoursSpent: double.parse(hours.text.trim()),
      quantityCompleted: linked || qty.isEmpty ? null : qty,
      boqId: linked ? boqId : null,
      boqItemId: linked ? boqItemId : null,
      quantityDone: linked ? double.tryParse(qty) : null,
      unit: linked ? boqUnit : null,
    );
  }

  @override
  void dispose() {
    description.dispose();
    hours.dispose();
    quantity.dispose();
  }
}

class _BlockerRow extends _Row {
  final description = TextEditingController();
  String? id;
  String severity = 'medium';

  _BlockerRow();

  factory _BlockerRow.fromJson(Map<String, dynamic> json) => _BlockerRow()
    ..id = json['id'] as String?
    ..description.text = _text(json['description'])
    ..severity = blockerSeverities.contains(json['severity']) ? json['severity'] as String : 'medium';

  Map<String, dynamic> toDraft() => {'id': ?id, 'description': description.text, 'severity': severity};

  @override
  void dispose() => description.dispose();
}

class _ManpowerRow extends _Row {
  final own = TextEditingController();
  final sub = TextEditingController();
  String trade;

  _ManpowerRow(this.trade);

  factory _ManpowerRow.fromJson(Map<String, dynamic> json) =>
      _ManpowerRow(manpowerTrades.contains(json['trade']) ? json['trade'] as String : 'other')
        ..own.text = _text(json['own'])
        ..sub.text = _text(json['sub']);

  Map<String, dynamic> toDraft() => {'trade': trade, 'own': own.text, 'sub': sub.text};

  int get ownCount => int.tryParse(own.text.trim()) ?? 0;
  int get subCount => int.tryParse(sub.text.trim()) ?? 0;

  @override
  void dispose() {
    own.dispose();
    sub.dispose();
  }
}

class _EquipmentRow extends _Row {
  final name = TextEditingController();
  final working = TextEditingController();
  final idle = TextEditingController();

  _EquipmentRow();

  factory _EquipmentRow.fromJson(Map<String, dynamic> json) => _EquipmentRow()
    ..name.text = _text(json['name'])
    ..working.text = _text(json['working'])
    ..idle.text = _text(json['idle']);

  Map<String, dynamic> toDraft() => {'name': name.text, 'working': working.text, 'idle': idle.text};

  double get workingHours => double.tryParse(working.text.trim()) ?? 0;
  double get idleHours => double.tryParse(idle.text.trim()) ?? 0;

  @override
  void dispose() {
    name.dispose();
    working.dispose();
    idle.dispose();
  }
}

class _MaterialRow extends _Row {
  final item = TextEditingController();
  final quantity = TextEditingController();
  final unit = TextEditingController();

  _MaterialRow();

  factory _MaterialRow.fromJson(Map<String, dynamic> json) => _MaterialRow()
    ..item.text = _text(json['item'])
    ..quantity.text = _text(json['quantity'])
    ..unit.text = _text(json['unit']);

  Map<String, dynamic> toDraft() => {'item': item.text, 'quantity': quantity.text, 'unit': unit.text};

  MaterialEntry toEntry() =>
      MaterialEntry(item: item.text.trim(), quantity: double.parse(quantity.text.trim()), unit: unit.text.trim());

  @override
  void dispose() {
    item.dispose();
    quantity.dispose();
    unit.dispose();
  }
}

class _HindranceRow extends _Row {
  final description = TextEditingController();
  TimeOfDay? from;
  TimeOfDay? to;
  String cause = hindranceCauses.first;

  _HindranceRow();

  factory _HindranceRow.fromJson(Map<String, dynamic> json) => _HindranceRow()
    ..description.text = _text(json['description'])
    ..from = parseClock(json['fromTime'] as String?)
    ..to = parseClock(json['toTime'] as String?)
    ..cause = hindranceCauses.contains(json['cause']) ? json['cause'] as String : 'other';

  Map<String, dynamic> toDraft() => {
        'description': description.text,
        'fromTime': ?(from == null ? null : clockText(from!)),
        'toTime': ?(to == null ? null : clockText(to!)),
        'cause': cause,
      };

  /// Both times set, and [to] after [from].
  bool get timesValid => from != null && to != null && to!.hour * 60 + to!.minute > from!.hour * 60 + from!.minute;

  @override
  void dispose() => description.dispose();
}

/// Daily progress report (DPR) for one project and day: work done, the site diary (weather,
/// manpower, equipment, materials, hindrances, safety) and up to five stamped photos that are
/// uploaded with the report. An unsent form is kept as a draft; a report already sent for the
/// day is opened for editing until a manager acknowledges it.
class DailyReportScreen extends StatefulWidget {
  const DailyReportScreen({super.key, this.report});

  /// One of the user's own reports to edit; null for a new report.
  final DailyReport? report;

  @override
  State<DailyReportScreen> createState() => _DailyReportScreenState();
}

class _DailyReportScreenState extends State<DailyReportScreen> {
  static const _lookbackDays = 7;
  static const _cameraPurpose = 'dpr';

  late final AppScope _scope = AppScope.of(context);
  late final String _userId = _scope.session.user!.id;
  late final String _slot = widget.report == null ? 'dpr' : 'dpr:${widget.report!.id}';
  final _drafts = FormDrafts();
  final _formKey = GlobalKey<FormState>();
  final _nextSteps = TextEditingController();
  final _notes = TextEditingController();
  final _safety = TextEditingController();
  final _weatherRemarks = TextEditingController();
  final _payments = TextEditingController();
  final _invoices = TextEditingController();
  final _vendor = TextEditingController();
  final _paymentReference = TextEditingController();
  final List<_ActivityRow> _activities = [_ActivityRow()];
  final List<_BlockerRow> _blockers = [];
  final List<_ManpowerRow> _manpower = [];
  final List<_EquipmentRow> _equipment = [];
  final List<_MaterialRow> _received = [];
  final List<_MaterialRow> _consumed = [];
  final List<_HindranceRow> _hindrances = [];
  final Map<String, TextEditingController> _customText = {};
  final Map<String, String?> _customSelect = {};
  final List<DraftPhoto> _photos = [];
  final Set<String> _locating = {};
  final Map<String, Future<void>> _locateJobs = {};
  final Set<String> _open = {'work'};
  late final AppLifecycleListener _lifecycle;

  /// Custom field values from a draft or a report, applied once the template is known.
  Map<String, dynamic> _customSeed = {};
  String? _weather;

  List<ProjectRef>? _projects;
  Object? _loadError;
  String? _projectId;
  String? _projectName;
  DateTime _day = DateUtils.dateOnly(DateTime.now());
  ReportTemplate? _template;
  bool _templateFailed = false;
  List<BoqItemRef> _boqItems = const [];

  /// The user's report already sent for the chosen project and day, while composing a new one.
  DailyReport? _existing;

  /// The report this form edits; null while it has not been created.
  String? _reportId;

  /// Photos the report already has on the server or queued for it.
  int _serverPhotos = 0;

  /// Idempotency-Key of the create, kept with the draft so every retry reuses it.
  String _requestId = AttendanceService.newRequestId();

  /// Bumped when the form's content is replaced, so fields showing an initial value rebuild.
  int _generation = 0;
  bool _ready = false;
  bool _dirty = false;
  bool _restored = false;
  bool _closing = false;
  Timer? _saveTimer;
  String? _step;
  String? _error;

  @override
  void initState() {
    super.initState();
    _lifecycle = AppLifecycleListener(onHide: _flushDraft);
    WidgetsBinding.instance.addPostFrameCallback((_) => _start());
  }

  @override
  void dispose() {
    _saveTimer?.cancel();
    if (_ready && _dirty && !_closing) unawaited(_drafts.save(_userId, _slot, _draftJson()));
    _lifecycle.dispose();
    for (final controller in [
      _nextSteps,
      _notes,
      _safety,
      _weatherRemarks,
      _payments,
      _invoices,
      _vendor,
      _paymentReference,
      ..._customText.values,
    ]) {
      controller.dispose();
    }
    _clearRows();
    super.dispose();
  }

  // Loading, drafts and recovery

  Future<void> _start() async {
    final draft = await _drafts.load(_userId, _slot);
    if (!mounted) return;
    if (draft != null) {
      await _applyDraft(draft);
      _restored = true;
      _dirty = true;
    } else if (widget.report != null) {
      _applyReport(widget.report!);
    }
    await _recoverCameraPhoto();
    if (!mounted) return;
    setState(() => _ready = true);
    final uploads = _scope.reports.photoUploads;
    await uploads.loadFor(_userId);
    unawaited(uploads.sync());
    await _loadProjects();
  }

  void _clearRows() {
    for (final rows in <List<_Row>>[_activities, _blockers, _manpower, _equipment, _received, _consumed, _hindrances]) {
      for (final row in rows) {
        row.dispose();
      }
      rows.clear();
    }
  }

  Future<void> _applyDraft(Map<String, dynamic> d) async {
    final photos = await _drafts.photosFromJson(_userId, d['photos']);
    if (!mounted) return;
    final financials = d['financials'] is Map<String, dynamic> ? d['financials'] as Map<String, dynamic> : const {};
    setState(() {
      _generation++;
      _clearRows();
      _projectId = d['projectId'] as String?;
      _projectName = d['projectName'] as String?;
      _day = DateTime.tryParse(_text(d['day'])) ?? _day;
      _reportId = d['reportId'] as String?;
      _requestId = (d['requestId'] as String?) ?? _requestId;
      _serverPhotos = (d['serverPhotos'] as num?)?.toInt() ?? 0;
      _activities.addAll(_maps(d['activities']).map(_ActivityRow.fromDraft));
      if (_activities.isEmpty) _activities.add(_ActivityRow());
      _blockers.addAll(_maps(d['blockers']).map(_BlockerRow.fromJson));
      _manpower.addAll(_maps(d['manpower']).map(_ManpowerRow.fromJson));
      _equipment.addAll(_maps(d['equipment']).map(_EquipmentRow.fromJson));
      _received.addAll(_maps(d['received']).map(_MaterialRow.fromJson));
      _consumed.addAll(_maps(d['consumed']).map(_MaterialRow.fromJson));
      _hindrances.addAll(_maps(d['hindrances']).map(_HindranceRow.fromJson));
      _nextSteps.text = _text(d['nextSteps']);
      _notes.text = _text(d['notes']);
      _safety.text = _text(d['safety']);
      _weather = weatherConditions.contains(d['weather']) ? d['weather'] as String : null;
      _weatherRemarks.text = _text(d['weatherRemarks']);
      _payments.text = _text(financials['payments']);
      _invoices.text = _text(financials['invoices']);
      _vendor.text = _text(financials['vendor']);
      _paymentReference.text = _text(financials['reference']);
      _customSeed = d['custom'] is Map<String, dynamic> ? Map.of(d['custom'] as Map<String, dynamic>) : {};
      _seedCustomFields(overwrite: true);
      _photos
        ..clear()
        ..addAll(photos);
      _openSectionsWithContent();
    });
  }

  /// Fills the form from a report on the server; photos already taken here stay.
  void _applyReport(DailyReport r) {
    setState(() {
      _generation++;
      _clearRows();
      _reportId = r.id;
      _projectId = r.projectId;
      if (r.projectName.isNotEmpty) _projectName = r.projectName;
      _day = r.day;
      _serverPhotos = r.photos.length;
      _existing = null;
      _activities.addAll(r.activities.map(_ActivityRow.from));
      if (_activities.isEmpty) _activities.add(_ActivityRow());
      _blockers.addAll(r.blockers.map((b) => _BlockerRow()
        ..id = b.id
        ..description.text = b.description
        ..severity = b.severity));
      _manpower.addAll(r.manpower.map((m) => _ManpowerRow(m.trade)
        ..own.text = '${m.ownCount}'
        ..sub.text = '${m.subcontractorCount}'));
      _equipment.addAll(r.equipment.map((e) => _EquipmentRow()
        ..name.text = e.name
        ..working.text = plainNumber(e.workingHours)
        ..idle.text = plainNumber(e.idleHours)));
      _received.addAll(r.materialsReceived.map(_materialRowOf));
      _consumed.addAll(r.materialsConsumed.map(_materialRowOf));
      _hindrances.addAll(r.hindrances.map((h) => _HindranceRow()
        ..description.text = h.description
        ..from = parseClock(h.fromTime)
        ..to = parseClock(h.toTime)
        ..cause = hindranceCauses.contains(h.cause) ? h.cause : 'other'));
      _nextSteps.text = r.nextSteps.join('\n');
      _notes.text = r.notes ?? '';
      _safety.text = r.safetyObservations ?? '';
      _weather = r.weather;
      _weatherRemarks.text = r.weatherRemarks ?? '';
      final financials = r.financials;
      _payments.text = financials == null ? '' : plainNumber(financials.paymentsProcessed);
      _invoices.text = financials == null ? '' : plainNumber(financials.invoicesReceived);
      _vendor.text = financials?.vendor ?? '';
      _paymentReference.text = financials?.paymentReference ?? '';
      _customSeed = {
        for (final entry in r.customFieldValues.entries)
          if (entry.value != null) entry.key: entry.value,
      };
      _seedCustomFields(overwrite: true);
      _openSectionsWithContent();
    });
  }

  static _MaterialRow _materialRowOf(MaterialEntry m) => _MaterialRow()
    ..item.text = m.item
    ..quantity.text = plainNumber(m.quantity)
    ..unit.text = m.unit;

  Map<String, dynamic> _draftJson() => {
        'projectId': ?_projectId,
        'projectName': ?_projectName,
        'day': isoDay(_day),
        'reportId': ?_reportId,
        'requestId': _requestId,
        'serverPhotos': _serverPhotos,
        'activities': [for (final r in _activities) r.toDraft()],
        'blockers': [for (final r in _blockers) r.toDraft()],
        'manpower': [for (final r in _manpower) r.toDraft()],
        'equipment': [for (final r in _equipment) r.toDraft()],
        'received': [for (final r in _received) r.toDraft()],
        'consumed': [for (final r in _consumed) r.toDraft()],
        'hindrances': [for (final r in _hindrances) r.toDraft()],
        'nextSteps': _nextSteps.text,
        'notes': _notes.text,
        'safety': _safety.text,
        'weather': ?_weather,
        'weatherRemarks': _weatherRemarks.text,
        'financials': {
          'payments': _payments.text,
          'invoices': _invoices.text,
          'vendor': _vendor.text,
          'reference': _paymentReference.text,
        },
        'custom': {
          ..._customSeed,
          for (final e in _customText.entries) e.key: e.value.text,
          for (final e in _customSelect.entries)
            if (e.value != null) e.key: e.value,
        },
        'photos': [for (final p in _photos) FormDrafts.photoToJson(p)],
      };

  /// Something changed: the form is now worth keeping, saved shortly after typing stops.
  void _changed() {
    _dirty = true;
    _saveTimer?.cancel();
    _saveTimer = Timer(const Duration(milliseconds: 600), _flushDraft);
  }

  void _flushDraft() {
    if (_dirty) unawaited(_saveDraft());
  }

  Future<void> _saveDraft() async {
    if (!_ready || _closing) return;
    _saveTimer?.cancel();
    await _drafts.save(_userId, _slot, _draftJson());
  }

  /// Starts over: drops the restored draft and its photos.
  Future<void> _discardRestored() async {
    await _drafts.clear(_userId, _slot, List.of(_photos));
    if (!mounted) return;
    setState(() {
      _photos.clear();
      _restored = false;
      _dirty = false;
      _requestId = AttendanceService.newRequestId();
      _reportId = null;
      _serverPhotos = 0;
    });
    final report = widget.report;
    if (report != null) {
      _applyReport(report);
    } else {
      setState(() {
        _generation++;
        _clearRows();
        _activities.add(_ActivityRow());
        for (final c in [_nextSteps, _notes, _safety, _weatherRemarks, _payments, _invoices, _vendor, _paymentReference]) {
          c.clear();
        }
        _weather = null;
        _customSeed = {};
        for (final c in _customText.values) {
          c.clear();
        }
        _customSelect.updateAll((_, _) => null);
      });
      unawaited(_checkExisting());
    }
  }

  /// A photo taken just before Android closed the app, for this form.
  Future<void> _recoverCameraPhoto() async {
    final recovery = _scope.cameraRecovery;
    final recovered = recovery.claim(_cameraPurpose);
    // Another form's interrupted photo stays for that form to claim.
    if (recovered == null || recovered.context['user'] != _userId || recovered.context['slot'] != _slot) return;
    final photo = recovered.photo;
    if (photo != null && _photoRoom > 0) await _keepPhoto(photo, await photo.lastModified());
    await recovery.forget();
  }

  Future<void> _loadProjects() async {
    setState(() => _loadError = null);
    try {
      final projects = await _scope.reports.myProjects();
      if (!mounted) return;
      setState(() {
        _projects = projects;
        final listed = projects.any((p) => p.id == _projectId);
        if (listed) _projectName = projects.firstWhere((p) => p.id == _projectId).name;
        // A report being edited stays on its project even if that project is no longer open.
        if (!listed && _reportId == null) _projectId = null;
        if (_projectId == null && projects.length == 1) {
          _projectId = projects.single.id;
          _projectName = projects.single.name;
        }
      });
      if (_projectId != null) unawaited(_projectChosen());
    } on Exception catch (e) {
      if (mounted) setState(() => _loadError = e);
    }
  }

  Future<void> _projectChosen() async {
    final projectId = _projectId;
    if (projectId == null) return;
    setState(() {
      _template = null;
      _templateFailed = false;
      _boqItems = const [];
      _existing = null;
    });
    await Future.wait([_loadTemplate(projectId), _loadBoq(projectId), _checkExisting()]);
  }

  Future<void> _loadTemplate(String projectId) async {
    setState(() => _templateFailed = false);
    try {
      final template = await _scope.reports.template(projectId);
      if (!mounted || _projectId != projectId) return;
      setState(() {
        _template = template;
        _seedCustomFields(overwrite: false);
        if (template != null && (template.fields.any((f) => f.required) || template.requireFinancials)) {
          _open.add('template');
        }
      });
    } on Exception catch (e) {
      if (kDebugMode) debugPrint('Report template not loaded: $e');
      if (mounted && _projectId == projectId) setState(() => _templateFailed = true);
    }
  }

  /// Without a reachable BOQ, quantities stay free text.
  Future<void> _loadBoq(String projectId) async {
    try {
      final items = await _scope.reports.boqItems(projectId);
      if (mounted && _projectId == projectId) setState(() => _boqItems = items);
    } on Exception catch (e) {
      if (kDebugMode) debugPrint('BOQ not loaded, quantities stay free text: $e');
    }
  }

  /// Looks for the user's report already sent for the chosen project and day. An untouched form
  /// opens it for editing; otherwise a banner offers to.
  Future<void> _checkExisting() async {
    final projectId = _projectId;
    final day = _day;
    if (projectId == null || _reportId != null) return;
    try {
      final found = await _scope.reports.myReportOn(_userId, projectId, day);
      if (!mounted || _projectId != projectId || _day != day || _reportId != null) return;
      if (found != null && found.editable && !_dirty) {
        _applyReport(found);
      } else {
        setState(() => _existing = found);
      }
    } on Exception catch (e) {
      // The server's duplicate check still applies when the report is sent.
      if (kDebugMode) debugPrint('Could not look up an existing report: $e');
    }
  }

  void _seedCustomFields({required bool overwrite}) {
    final template = _template;
    if (template == null) return;
    for (final field in template.fields) {
      final seed = _customSeed[field.key];
      if (field.type == 'select') {
        final value = seed?.toString();
        if (overwrite || !_customSelect.containsKey(field.key)) {
          _customSelect[field.key] = field.options.contains(value) ? value : null;
        }
      } else if (field.type != 'photo') {
        final controller = _customText.putIfAbsent(field.key, TextEditingController.new);
        if (overwrite || controller.text.isEmpty) {
          var text = seed == null ? '' : (seed is num ? plainNumber(seed.toDouble()) : seed.toString());
          if (field.type == 'date' && text.length >= 10) text = text.substring(0, 10);
          controller.text = text;
        }
      }
    }
  }

  void _openSectionsWithContent() {
    if (_weather != null || _weatherRemarks.text.isNotEmpty) _open.add('weather');
    if (_manpower.isNotEmpty) _open.add('manpower');
    if (_equipment.isNotEmpty) _open.add('equipment');
    if (_received.isNotEmpty) _open.add('received');
    if (_consumed.isNotEmpty) _open.add('consumed');
    if (_hindrances.isNotEmpty) _open.add('hindrances');
    if (_safety.text.isNotEmpty) _open.add('safety');
    if (_blockers.isNotEmpty) _open.add('blockers');
    if (_nextSteps.text.isNotEmpty || _notes.text.isNotEmpty) _open.add('notes');
    if (_template?.fields.isNotEmpty ?? false) _open.add('template');
  }

  // Photos

  int get _photoRoom => maxReportPhotos - _serverPhotos - _photos.length;

  Future<void> _takePhoto() async {
    if (_photoRoom <= 0) return;
    final l10n = context.l10n;
    final recovery = _scope.cameraRecovery;
    await _saveDraft();
    await recovery.remember(_cameraPurpose, {'user': _userId, 'slot': _slot});
    try {
      final shot = await openSiteCamera();
      if (shot != null) await _keepPhoto(shot, DateTime.now());
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    } finally {
      await recovery.forget();
    }
  }

  /// Keeps the photo with the draft and reads where it was taken. A photo recovered long after it
  /// was taken gets no location rather than a wrong one.
  Future<void> _keepPhoto(XFile shot, DateTime takenAt) async {
    final photo = await _drafts.keepPhoto(_userId, shot.path, takenAt);
    if (!mounted) return;
    setState(() => _photos.add(photo));
    _dirty = true;
    await _saveDraft();
    if (DateTime.now().difference(takenAt) < const Duration(minutes: 15)) _locate(photo);
  }

  void _locate(DraftPhoto photo) {
    final l10n = context.l10n;
    final path = photo.file.path;
    setState(() => _locating.add(path));
    Future<void> job() async {
      AttendanceLocation? location;
      try {
        location = await _scope.location.capture();
      } on Exception catch (e) {
        if (kDebugMode) debugPrint('No GPS fix for the photo: $e');
        AppScope.showMessage(l10n.photoSavedWithoutLocation);
      }
      if (!mounted) return;
      setState(() {
        _locating.remove(path);
        final index = _photos.indexWhere((p) => p.file.path == path);
        if (index >= 0 && location != null) _photos[index] = _photos[index].withLocation(location);
      });
      _changed();
    }

    _locateJobs[path] = job().whenComplete(() => _locateJobs.remove(path));
  }

  void _removePhoto(DraftPhoto photo) {
    setState(() => _photos.remove(photo));
    unawaited(_drafts.discardPhoto(photo));
    _changed();
  }

  // Pickers

  Future<void> _pickDay() async {
    final today = DateUtils.dateOnly(DateTime.now());
    final first = today.subtract(const Duration(days: _lookbackDays));
    final picked = await showDatePicker(
      context: context,
      initialDate: _day.isBefore(first) || _day.isAfter(today) ? today : _day,
      firstDate: first,
      lastDate: today,
    );
    if (picked == null || picked == _day) return;
    setState(() {
      _day = picked;
      _existing = null;
    });
    _changed();
    unawaited(_checkExisting());
  }

  Future<void> _pickTime(_HindranceRow row, {required bool from}) async {
    final current = from ? row.from : row.to;
    final picked = await showTimePicker(context: context, initialTime: current ?? TimeOfDay.now());
    if (picked == null) return;
    setState(() {
      if (from) {
        row.from = picked;
      } else {
        row.to = picked;
      }
    });
    _changed();
  }

  Future<void> _pickBoq(_ActivityRow row) async {
    final item = await showModalBottomSheet<BoqItemRef>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _BoqPicker(items: _boqItems),
    );
    if (item == null) return;
    setState(() => row.link(item));
    _changed();
  }

  Future<void> _pickCustomDate(TextEditingController controller) async {
    final today = DateUtils.dateOnly(DateTime.now());
    final picked = await showDatePicker(
      context: context,
      initialDate: DateTime.tryParse(controller.text) ?? today,
      firstDate: DateTime(today.year - 5),
      lastDate: DateTime(today.year + 5),
    );
    if (picked == null) return;
    controller.text = isoDay(picked);
    _changed();
  }

  // Sending

  List<String> get _nextStepValues =>
      _nextSteps.text.split('\n').map((line) => line.trim()).where((line) => line.isNotEmpty).toList();

  List<ReportBlocker> get _blockerValues => [
        for (final row in _blockers)
          if (row.description.text.trim().isNotEmpty)
            ReportBlocker(id: row.id, description: row.description.text.trim(), severity: row.severity),
      ];

  int get _photoCount => _serverPhotos + _photos.length;

  Map<String, dynamic>? _customValues() {
    final template = _template;
    if (template == null || template.fields.isEmpty) return null;
    final values = <String, dynamic>{};
    for (final field in template.fields) {
      if (field.type == 'select') {
        final value = _customSelect[field.key];
        if (value != null) values[field.key] = value;
      } else if (field.type == 'photo') {
        // The photos themselves upload with the report; the field records how many there are.
        if (_photoCount > 0) values[field.key] = '$_photoCount';
      } else {
        final text = _customText[field.key]?.text.trim() ?? '';
        if (text.isNotEmpty) values[field.key] = field.type == 'number' ? double.parse(text) : text;
      }
    }
    return values;
  }

  DailyReportInput _input() {
    final requireFinancials = _template?.requireFinancials ?? false;
    return DailyReportInput(
      day: _day,
      activities: [for (final row in _activities) row.toActivity()],
      blockers: _blockerValues,
      nextSteps: _nextStepValues,
      notes: _notes.text.trim(),
      weather: _weather,
      weatherRemarks: _weatherRemarks.text.trim(),
      manpower: [
        for (final row in _manpower)
          if (row.ownCount + row.subCount > 0)
            ManpowerEntry(trade: row.trade, ownCount: row.ownCount, subcontractorCount: row.subCount),
      ],
      equipment: [
        for (final row in _equipment)
          EquipmentEntry(name: row.name.text.trim(), workingHours: row.workingHours, idleHours: row.idleHours),
      ],
      materialsReceived: [for (final row in _received) row.toEntry()],
      materialsConsumed: [for (final row in _consumed) row.toEntry()],
      hindrances: [
        for (final row in _hindrances)
          HindranceEntry(
            description: row.description.text.trim(),
            fromTime: clockText(row.from!),
            toTime: clockText(row.to!),
            cause: row.cause,
          ),
      ],
      safetyObservations: _safety.text.trim(),
      financials: requireFinancials
          ? ReportFinancials(
              paymentsProcessed: double.tryParse(_payments.text.trim()) ?? 0,
              invoicesReceived: double.tryParse(_invoices.text.trim()) ?? 0,
              vendor: _vendor.text.trim().isEmpty ? null : _vendor.text.trim(),
              paymentReference: _paymentReference.text.trim().isEmpty ? null : _paymentReference.text.trim(),
            )
          : null,
      customFieldValues: _customValues(),
    );
  }

  /// Why the form cannot be sent yet, or null.
  String? _problem(AppLocalizations l10n) {
    if (!_formKey.currentState!.validate()) return l10n.fixHighlighted;
    if (_activities.isEmpty) return l10n.reportNeedsActivity;
    for (final (index, row) in _hindrances.indexed) {
      if (!row.timesValid) return l10n.hindranceTimesInvalid(index + 1);
    }
    if (_equipment.any((row) => row.workingHours + row.idleHours > 24)) return l10n.equipmentHoursTooMany;
    final template = _template;
    if (template == null) return null;
    final missing = template.missingCategories(_activities.map((row) => row.toActivity()));
    if (missing.isNotEmpty) {
      return l10n.templateNeedsCategories(missing.map((c) => categoryLabel(l10n, c)).join(', '));
    }
    if (template.requireBlockers && _blockerValues.isEmpty) return l10n.templateNeedsBlockers;
    if (template.requireNextSteps && _nextStepValues.isEmpty) return l10n.templateNeedsNextSteps;
    if (template.requireFinancials &&
        (double.tryParse(_payments.text.trim()) ?? 0) == 0 &&
        (double.tryParse(_invoices.text.trim()) ?? 0) == 0) {
      return l10n.templateNeedsFinancials;
    }
    for (final field in template.fields) {
      if (field.type == 'photo' && field.required && _photoCount == 0) return l10n.templateNeedsPhoto(field.label);
    }
    return null;
  }

  /// Caption sent with the photos to the WhatsApp group (English, like the stamp).
  List<String> _caption(String projectName, DailyReportInput input) {
    final workers = input.manpower.fold(0, (sum, m) => sum + m.ownCount + m.subcontractorCount);
    return [
      'Project: $projectName',
      'Date: ${isoDay(input.day)}',
      if (input.weather != null) 'Weather: ${input.weather}',
      if (workers > 0) 'Manpower: $workers',
      for (final a in input.activities)
        'Work: ${a.description} (${a.category}, ${a.hoursSpent}h)'
            '${a.quantityDone != null ? ' - ${plainNumber(a.quantityDone!)} ${a.unit ?? ''}'.trimRight() : ''}'
            '${a.quantityCompleted != null ? ' - ${a.quantityCompleted}' : ''}',
      for (final h in input.hindrances) 'Hindrance ${h.fromTime}-${h.toTime} [${h.cause}]: ${h.description}',
      for (final b in input.blockers) 'Blocker [${b.severity}]: ${b.description}',
      for (final step in input.nextSteps) 'Next: $step',
    ];
  }

  Future<void> _submit() async {
    final l10n = context.l10n;
    FocusScope.of(context).unfocus();
    final problem = _problem(l10n);
    if (problem != null) {
      setState(() {
        _openSectionsWithContent();
        _error = problem;
      });
      return;
    }
    final projectId = _projectId!;
    final projectName = _projectName ?? '';
    setState(() => _error = null);
    try {
      if (_locateJobs.isNotEmpty) {
        setState(() => _step = l10n.stepGps);
        await Future.wait(_locateJobs.values.toList());
      }
      setState(() => _step = l10n.stepSubmitting);
      final input = _input();
      final editing = _reportId != null;
      final DailyReport saved;
      if (editing) {
        saved = await _scope.reports.updateDaily(projectId, _reportId!, input);
      } else {
        try {
          saved = await _scope.reports.submitDaily(projectId, input, requestId: _requestId);
        } on ApiException catch (e) {
          if (e.statusCode != 409) rethrow;
          if (mounted) setState(() => _step = null);
          await _offerExisting();
          return;
        }
      }
      // From here on a retry is an update, even if the app closes before the photos are done.
      _reportId = saved.id;
      await _saveDraft();

      final shares = <File>[];
      GeoStampDetails? shareDetails;
      if (_photos.isNotEmpty) {
        setState(() => _step = l10n.stepStamping);
        final queue = _scope.reports.photoUploads;
        final caption = _caption(projectName, input);
        for (final photo in List.of(_photos)) {
          final details = GeoStampDetails(
            kind: StampKind.siteReport,
            personName: _scope.session.user!.name,
            at: photo.takenAt,
            location: photo.location,
            extraCaption: caption,
          );
          final original = await photo.file.readAsBytes();
          final upload = await GeoStamp.renderForUpload(original, details);
          shares.add(await GeoStamp.renderToFile(original, details));
          shareDetails ??= details;
          await queue.add(
            id: AttendanceService.newRequestId(),
            target: SitePhotoTarget.report,
            recordId: saved.id,
            projectId: projectId,
            jpeg: upload,
            takenAt: photo.takenAt,
            location: photo.location,
          );
          // Queued: drop it from the draft so a later retry does not send it twice.
          _photos.remove(photo);
          _serverPhotos++;
          await _drafts.discardPhoto(photo);
          await _saveDraft();
        }
      }

      _closing = true;
      await _drafts.clear(_userId, _slot, const []);
      if (shares.isNotEmpty) unawaited(_uploadPhotos(saved.id, l10n));
      if (!mounted) return;
      if (shares.isEmpty) {
        AppScope.showMessage(editing ? l10n.reportUpdated : l10n.reportSubmitted);
        Navigator.pop(context);
        return;
      }
      AppScope.showMessage(l10n.reportSavedPhotosUploading);
      await Navigator.of(context).pushReplacement(
        MaterialPageRoute<void>(
          builder: (_) => StampedPhotoScreen(
            photo: shares.first,
            morePhotos: shares.sublist(1),
            details: shareDetails!,
            title: l10n.reportSubmittedTitle,
            prompt: l10n.sharePromptReport,
          ),
        ),
      );
    } on Exception catch (e) {
      if (mounted) setState(() => _error = describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _step = null);
    }
  }

  Future<void> _uploadPhotos(String reportId, AppLocalizations l10n) async {
    final queue = _scope.reports.photoUploads;
    try {
      await queue.sync(force: true);
      if (queue.forRecord(reportId).isNotEmpty) AppScope.showMessage(l10n.photosUploadFailed);
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    }
  }

  /// The server already has a report for this project and day: offer to open it for editing.
  Future<void> _offerExisting() async {
    final l10n = context.l10n;
    final found = await _scope.reports.myReportOn(_userId, _projectId!, _day);
    if (!mounted) return;
    if (found == null) {
      setState(() => _error = l10n.reportExistsForDay);
      return;
    }
    setState(() => _existing = found);
    if (!found.editable) {
      setState(() => _error = l10n.reportExistsAcknowledged);
      return;
    }
    await _editExisting(found);
  }

  Future<void> _editExisting(DailyReport found) async {
    final l10n = context.l10n;
    if (_dirty) {
      final open = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text(l10n.openExistingReportTitle),
          content: Text(l10n.openExistingReportBody),
          actions: [
            TextButton(onPressed: () => Navigator.pop(context), child: Text(l10n.cancel)),
            FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(l10n.openReport)),
          ],
        ),
      );
      if (open != true || !mounted) return;
    }
    _applyReport(found);
    setState(() => _error = null);
    _changed();
  }

  Future<void> _onPop(bool didPop, Object? result) async {
    if (didPop) return;
    final keep = await askKeepDraft(context);
    if (keep == null || !mounted) return;
    if (keep) {
      await _saveDraft();
    } else {
      await _drafts.clear(_userId, _slot, List.of(_photos));
    }
    _closing = true;
    if (mounted) Navigator.of(context).pop();
  }

  // UI

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final projects = _projects;
    Widget body;
    if (projects == null && _loadError != null) {
      body = ErrorRetry(message: describeError(l10n, _loadError!), onRetry: _loadProjects);
    } else if (!_ready || projects == null) {
      body = const Center(child: CircularProgressIndicator());
    } else if (projects.isEmpty && _reportId == null) {
      body = Padding(
        padding: const EdgeInsets.all(32),
        child: Center(child: Text(l10n.noProjects, textAlign: TextAlign.center)),
      );
    } else {
      body = _form(l10n, projects);
    }
    return PopScope(
      canPop: !_dirty || _closing,
      onPopInvokedWithResult: _onPop,
      child: Scaffold(
        appBar: AppBar(
          title: Text(_reportId == null ? l10n.reportTitle : l10n.editReportTitle),
          actions: [
            IconButton(
              tooltip: l10n.myReports,
              icon: const Icon(Icons.history),
              onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const MyReportsScreen())),
            ),
          ],
        ),
        body: Stack(children: [body, if (_step != null) ProgressOverlay(message: _step!)]),
      ),
    );
  }

  Widget _section(String key, String title, IconData icon, Widget child, {String? summary}) => FoldingSection(
        title: title,
        summary: summary,
        icon: icon,
        expanded: _open.contains(key),
        onToggle: () => setState(() {
          if (!_open.remove(key)) _open.add(key);
        }),
        child: child,
      );

  Widget _addButton(String label, VoidCallback onPressed) => Align(
        alignment: Alignment.centerLeft,
        child: TextButton.icon(
          onPressed: () {
            setState(onPressed);
            _changed();
          },
          icon: const Icon(Icons.add),
          label: Text(label),
        ),
      );

  /// One entry of a repeating group, with a remove action unless [onRemove] is null.
  Widget _entry(Object row, List<Widget> children, VoidCallback? onRemove) {
    final theme = Theme.of(context);
    return Padding(
      key: ObjectKey(row),
      padding: const EdgeInsets.only(bottom: 10),
      child: DecoratedBox(
        decoration: BoxDecoration(
          border: Border.all(color: theme.colorScheme.outlineVariant),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(10, 10, 10, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              ...children,
              if (onRemove == null)
                const SizedBox(height: 10)
              else
                Align(
                  alignment: Alignment.centerRight,
                  child: TextButton.icon(
                    onPressed: () {
                      setState(onRemove);
                      _changed();
                    },
                    icon: const Icon(Icons.delete_outline),
                    label: Text(context.l10n.remove),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _form(AppLocalizations l10n, List<ProjectRef> projects) {
    final theme = Theme.of(context);
    final editing = _reportId != null;
    final existing = _existing;
    final template = _template;
    final workers = _manpower.fold(0, (sum, row) => sum + row.ownCount + row.subCount);
    final blockedByAcknowledged = !editing && existing != null && !existing.editable;

    return Form(
      key: _formKey,
      onChanged: _changed,
      child: ListView(
        key: ValueKey(_generation),
        padding: const EdgeInsets.all(16),
        children: [
          if (_restored) DraftRestoredBanner(onDiscard: _discardRestored),
          if (editing)
            Card(
              color: theme.colorScheme.secondaryContainer.withValues(alpha: 0.4),
              child: ListTile(leading: const Icon(Icons.edit_note), title: Text(l10n.editingReport)),
            ),
          if (!editing && existing != null)
            Card(
              child: ListTile(
                leading: Icon(existing.editable ? Icons.info_outline : Icons.lock_outline),
                title: Text(existing.editable ? l10n.reportExistsForDay : l10n.reportExistsAcknowledged),
                trailing: TextButton(
                  onPressed: existing.editable
                      ? () => _editExisting(existing)
                      : () => Navigator.of(context).push(
                            MaterialPageRoute<void>(builder: (_) => ReportDetailScreen(report: existing)),
                          ),
                  child: Text(existing.editable ? l10n.editIt : l10n.viewIt),
                ),
              ),
            ),
          if (editing)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.apartment_outlined),
              title: Text(l10n.project),
              subtitle: Text(_projectName ?? ''),
            )
          else
            DropdownButtonFormField<String>(
              initialValue: _projectId,
              isExpanded: true,
              decoration: InputDecoration(labelText: l10n.project),
              items: [for (final p in projects) DropdownMenuItem(value: p.id, child: Text(p.name))],
              onChanged: (value) {
                setState(() {
                  _projectId = value;
                  _projectName = projects.firstWhere((p) => p.id == value).name;
                });
                unawaited(_projectChosen());
              },
              validator: (value) => value == null ? l10n.required : null,
            ),
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.event_outlined),
            title: Text(l10n.reportDate),
            subtitle: Text(formatDay(_day)),
            onTap: editing ? null : _pickDay,
          ),
          if (_templateFailed)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: Icon(Icons.warning_amber_rounded, color: theme.colorScheme.error),
              title: Text(l10n.templateLoadFailed),
              trailing: TextButton(onPressed: () => _loadTemplate(_projectId!), child: Text(l10n.retry)),
            ),
          const SizedBox(height: 8),
          _section('work', l10n.activities, Icons.construction_outlined, _workSection(l10n),
              summary: [
                '${_activities.length}',
                if (template != null && template.requiredActivityCategories.isNotEmpty)
                  l10n.templateNeedsCategories(
                      template.requiredActivityCategories.map((c) => categoryLabel(l10n, c)).join(', ')),
              ].join('  |  ')),
          _section('weather', l10n.sectionWeather, Icons.wb_cloudy_outlined, _weatherSection(l10n),
              summary: _weather == null ? null : weatherLabel(l10n, _weather!)),
          _section('manpower', l10n.sectionManpower, Icons.groups_outlined, _manpowerSection(l10n),
              summary: workers > 0 ? l10n.workersCount(workers) : null),
          _section('equipment', l10n.sectionEquipment, Icons.precision_manufacturing_outlined, _equipmentSection(l10n),
              summary: _equipment.isEmpty ? null : '${_equipment.length}'),
          _section('received', l10n.sectionMaterialsReceived, Icons.local_shipping_outlined,
              _materialSection(l10n, _received),
              summary: _received.isEmpty ? null : '${_received.length}'),
          _section('consumed', l10n.sectionMaterialsConsumed, Icons.inventory_outlined, _materialSection(l10n, _consumed),
              summary: _consumed.isEmpty ? null : '${_consumed.length}'),
          _section('hindrances', l10n.sectionHindrances, Icons.pause_circle_outline, _hindranceSection(l10n),
              summary: _hindrances.isEmpty ? null : '${_hindrances.length}'),
          _section(
            'safety',
            l10n.sectionSafety,
            Icons.health_and_safety_outlined,
            TextFormField(
              controller: _safety,
              minLines: 2,
              maxLines: 5,
              maxLength: 2000,
              decoration: InputDecoration(labelText: l10n.sectionSafety, hintText: l10n.safetyObservationsHint),
            ),
          ),
          _section('blockers', l10n.blockers, Icons.block_outlined, _blockerSection(l10n),
              summary: [
                if (_blockers.isNotEmpty) '${_blockers.length}',
                if (template?.requireBlockers ?? false) l10n.templateNeedsBlockers,
              ].join('  |  ')),
          if (template != null && (template.fields.isNotEmpty || template.requireFinancials))
            _section('template', l10n.sectionTemplate, Icons.assignment_outlined, _templateSection(l10n, template)),
          _section(
            'notes',
            l10n.sectionNotes,
            Icons.notes_outlined,
            Column(
              children: [
                TextFormField(
                  controller: _nextSteps,
                  minLines: 2,
                  maxLines: 5,
                  decoration: InputDecoration(
                    labelText: l10n.nextSteps,
                    helperText: (template?.requireNextSteps ?? false) ? l10n.templateNeedsNextSteps : null,
                  ),
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _notes,
                  minLines: 2,
                  maxLines: 5,
                  maxLength: 2000,
                  decoration: InputDecoration(labelText: l10n.notes),
                ),
              ],
            ),
          ),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(l10n.sitePhotos, style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
                  const SizedBox(height: 4),
                  Text(l10n.photoSharedNotUploaded,
                      style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
                  const SizedBox(height: 10),
                  DraftPhotoStrip(
                    photos: _photos,
                    locating: _locating,
                    max: maxReportPhotos,
                    alreadyAttached: _serverPhotos,
                    onAdd: _step == null ? _takePhoto : null,
                    onRemove: _step == null ? _removePhoto : null,
                  ),
                ],
              ),
            ),
          ),
          if (_error != null) ...[
            const SizedBox(height: 8),
            Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
          ],
          const SizedBox(height: 16),
          PrimaryButton(
            icon: editing ? Icons.save_outlined : Icons.send,
            label: editing ? l10n.saveChanges : l10n.submitReport,
            onPressed: _step == null && !blockedByAcknowledged ? _submit : null,
          ),
          const SizedBox(height: 24),
        ],
      ),
    );
  }

  String? _requiredText(String? value) => (value ?? '').trim().isEmpty ? context.l10n.required : null;

  String? _optionalHours(String? value) {
    final text = (value ?? '').trim();
    if (text.isEmpty) return null;
    final hours = double.tryParse(text);
    return hours == null || hours < 0 || hours > 24 ? context.l10n.invalidHours : null;
  }

  String? _optionalCount(String? value) {
    final text = (value ?? '').trim();
    if (text.isEmpty) return null;
    final count = int.tryParse(text);
    return count == null || count < 0 || count > 10000 ? context.l10n.invalidCount : null;
  }

  String? _requiredQuantity(String? value) {
    final quantity = double.tryParse((value ?? '').trim());
    return quantity == null || quantity < 0 ? context.l10n.invalidNumber : null;
  }

  static const _decimal = TextInputType.numberWithOptions(decimal: true);

  Widget _workSection(AppLocalizations l10n) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final row in _activities)
          _entry(row, [
            TextFormField(
              controller: row.description,
              decoration: InputDecoration(labelText: l10n.activityDescription),
              validator: _requiredText,
            ),
            const SizedBox(height: 8),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: DropdownButtonFormField<String>(
                    initialValue: row.category,
                    isExpanded: true,
                    decoration: InputDecoration(labelText: l10n.category),
                    items: [
                      for (final c in activityCategories) DropdownMenuItem(value: c, child: Text(categoryLabel(l10n, c))),
                    ],
                    onChanged: (value) => setState(() => row.category = value ?? row.category),
                  ),
                ),
                const SizedBox(width: 8),
                SizedBox(
                  width: 88,
                  child: TextFormField(
                    controller: row.hours,
                    keyboardType: _decimal,
                    decoration: InputDecoration(labelText: l10n.hours),
                    validator: (value) {
                      final hours = double.tryParse((value ?? '').trim());
                      return hours == null || hours <= 0 || hours > 24 ? l10n.invalidHours : null;
                    },
                  ),
                ),
              ],
            ),
            if (_boqItems.isNotEmpty || row.linked)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.list_alt_outlined),
                title: Text(row.linked ? (row.boqLabel ?? l10n.pickBoqItem) : l10n.pickBoqItem,
                    maxLines: 2, overflow: TextOverflow.ellipsis),
                subtitle: row.linked ? null : Text(l10n.unlinkBoq),
                trailing: row.linked
                    ? IconButton(
                        tooltip: l10n.remove,
                        icon: const Icon(Icons.link_off),
                        onPressed: () {
                          setState(() => row.link(null));
                          _changed();
                        },
                      )
                    : const Icon(Icons.chevron_right),
                onTap: _boqItems.isEmpty ? null : () => _pickBoq(row),
              ),
            TextFormField(
              controller: row.quantity,
              keyboardType: row.linked ? _decimal : TextInputType.text,
              decoration: InputDecoration(
                labelText: row.linked && (row.boqUnit ?? '').isNotEmpty
                    ? '${l10n.quantityDone} (${row.boqUnit})'
                    : l10n.quantityDone,
                hintText: row.linked ? null : l10n.quantityDoneHint,
              ),
              validator: row.linked ? _requiredQuantity : null,
            ),
          ], _activities.length > 1 ? () => _activities.remove(row..dispose()) : null),
        _addButton(l10n.addActivity, () => _activities.add(_ActivityRow())),
      ],
    );
  }

  Widget _weatherSection(AppLocalizations l10n) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final condition in weatherConditions)
              ChoiceChip(
                label: Text(weatherLabel(l10n, condition)),
                selected: _weather == condition,
                onSelected: (selected) {
                  setState(() => _weather = selected ? condition : null);
                  _changed();
                },
              ),
          ],
        ),
        const SizedBox(height: 8),
        TextFormField(
          controller: _weatherRemarks,
          maxLength: 300,
          decoration: InputDecoration(labelText: l10n.weatherRemarks),
        ),
      ],
    );
  }

  Widget _manpowerSection(AppLocalizations l10n) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final row in _manpower)
          _entry(row, [
            DropdownButtonFormField<String>(
              initialValue: row.trade,
              isExpanded: true,
              decoration: InputDecoration(labelText: l10n.trade),
              items: [for (final t in manpowerTrades) DropdownMenuItem(value: t, child: Text(tradeLabel(l10n, t)))],
              onChanged: (value) => setState(() => row.trade = value ?? row.trade),
            ),
            const SizedBox(height: 8),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: TextFormField(
                    controller: row.own,
                    keyboardType: TextInputType.number,
                    decoration: InputDecoration(labelText: l10n.ownCount),
                    validator: _optionalCount,
                    onChanged: (_) => setState(() {}),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: TextFormField(
                    controller: row.sub,
                    keyboardType: TextInputType.number,
                    decoration: InputDecoration(labelText: l10n.subcontractorCount),
                    validator: _optionalCount,
                    onChanged: (_) => setState(() {}),
                  ),
                ),
              ],
            ),
          ], () => _manpower.remove(row..dispose())),
        _addButton(l10n.addTrade, () {
          final used = _manpower.map((row) => row.trade).toSet();
          _manpower.add(_ManpowerRow(manpowerTrades.firstWhere((t) => !used.contains(t), orElse: () => 'other')));
        }),
      ],
    );
  }

  Widget _equipmentSection(AppLocalizations l10n) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final row in _equipment)
          _entry(row, [
            TextFormField(
              controller: row.name,
              decoration: InputDecoration(labelText: l10n.equipmentName),
              validator: _requiredText,
            ),
            const SizedBox(height: 8),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: TextFormField(
                    controller: row.working,
                    keyboardType: _decimal,
                    decoration: InputDecoration(labelText: l10n.workingHours),
                    validator: _optionalHours,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: TextFormField(
                    controller: row.idle,
                    keyboardType: _decimal,
                    decoration: InputDecoration(labelText: l10n.idleHours),
                    validator: _optionalHours,
                  ),
                ),
              ],
            ),
          ], () => _equipment.remove(row..dispose())),
        _addButton(l10n.addEquipment, () => _equipment.add(_EquipmentRow())),
      ],
    );
  }

  Widget _materialSection(AppLocalizations l10n, List<_MaterialRow> rows) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final row in rows)
          _entry(row, [
            TextFormField(
              controller: row.item,
              decoration: InputDecoration(labelText: l10n.itemName, hintText: l10n.itemNameHint),
              validator: _requiredText,
            ),
            const SizedBox(height: 8),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: TextFormField(
                    controller: row.quantity,
                    keyboardType: _decimal,
                    decoration: InputDecoration(labelText: l10n.quantity),
                    validator: _requiredQuantity,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: TextFormField(
                    controller: row.unit,
                    decoration: InputDecoration(labelText: l10n.unit, hintText: l10n.unitHint),
                    validator: _requiredText,
                  ),
                ),
              ],
            ),
          ], () => rows.remove(row..dispose())),
        _addButton(l10n.addMaterial, () => rows.add(_MaterialRow())),
      ],
    );
  }

  Widget _hindranceSection(AppLocalizations l10n) {
    final localizations = MaterialLocalizations.of(context);
    String timeLabel(String label, TimeOfDay? time) =>
        time == null ? label : '$label  ${localizations.formatTimeOfDay(time)}';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final row in _hindrances)
          _entry(row, [
            TextFormField(
              controller: row.description,
              decoration: InputDecoration(labelText: l10n.hindranceDescription),
              validator: _requiredText,
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () => _pickTime(row, from: true),
                    icon: const Icon(Icons.schedule, size: 18),
                    label: Text(timeLabel(l10n.fromTime, row.from)),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () => _pickTime(row, from: false),
                    icon: const Icon(Icons.schedule, size: 18),
                    label: Text(timeLabel(l10n.toTime, row.to)),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            DropdownButtonFormField<String>(
              initialValue: row.cause,
              isExpanded: true,
              decoration: InputDecoration(labelText: l10n.cause),
              items: [for (final c in hindranceCauses) DropdownMenuItem(value: c, child: Text(causeLabel(l10n, c)))],
              onChanged: (value) => setState(() => row.cause = value ?? row.cause),
            ),
          ], () => _hindrances.remove(row..dispose())),
        _addButton(l10n.addHindrance, () => _hindrances.add(_HindranceRow())),
      ],
    );
  }

  Widget _blockerSection(AppLocalizations l10n) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final row in _blockers)
          _entry(row, [
            TextFormField(
              controller: row.description,
              decoration: InputDecoration(labelText: l10n.blockerDescription),
              validator: _requiredText,
            ),
            const SizedBox(height: 8),
            DropdownButtonFormField<String>(
              initialValue: row.severity,
              isExpanded: true,
              decoration: InputDecoration(labelText: l10n.severity),
              items: [
                for (final s in blockerSeverities) DropdownMenuItem(value: s, child: Text(severityLabel(l10n, s))),
              ],
              onChanged: (value) => setState(() => row.severity = value ?? row.severity),
            ),
          ], () => _blockers.remove(row..dispose())),
        _addButton(l10n.addBlocker, () => _blockers.add(_BlockerRow())),
      ],
    );
  }

  Widget _templateSection(AppLocalizations l10n, ReportTemplate template) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final field in template.fields)
          Padding(padding: const EdgeInsets.only(bottom: 12), child: _customField(l10n, field)),
        if (template.requireFinancials) ...[
          Text(l10n.sectionFinancials, style: Theme.of(context).textTheme.titleSmall),
          const SizedBox(height: 8),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: TextFormField(
                  controller: _payments,
                  keyboardType: _decimal,
                  decoration: InputDecoration(labelText: l10n.paymentsProcessed),
                  validator: (v) => (v ?? '').trim().isEmpty ? null : _requiredQuantity(v),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: TextFormField(
                  controller: _invoices,
                  keyboardType: _decimal,
                  decoration: InputDecoration(labelText: l10n.invoicesReceived),
                  validator: (v) => (v ?? '').trim().isEmpty ? null : _requiredQuantity(v),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          TextFormField(controller: _vendor, maxLength: 120, decoration: InputDecoration(labelText: l10n.vendor)),
          TextFormField(
            controller: _paymentReference,
            maxLength: 120,
            decoration: InputDecoration(labelText: l10n.paymentReference),
          ),
        ],
      ],
    );
  }

  Widget _customField(AppLocalizations l10n, TemplateField field) {
    final label = field.required ? '${field.label} *' : field.label;
    switch (field.type) {
      case 'select':
        return DropdownButtonFormField<String>(
          initialValue: _customSelect[field.key],
          isExpanded: true,
          decoration: InputDecoration(labelText: label, helperText: field.helpText),
          items: [for (final option in field.options) DropdownMenuItem(value: option, child: Text(option))],
          onChanged: (value) => setState(() => _customSelect[field.key] = value),
          validator: (value) => field.required && value == null ? l10n.required : null,
        );
      case 'photo':
        return ListTile(
          contentPadding: EdgeInsets.zero,
          leading: const Icon(Icons.photo_camera_outlined),
          title: Text(label),
          subtitle: Text(field.helpText ?? l10n.photoFieldHint),
        );
      case 'date':
        final controller = _customText.putIfAbsent(field.key, TextEditingController.new);
        return TextFormField(
          controller: controller,
          readOnly: true,
          decoration: InputDecoration(
            labelText: label,
            helperText: field.helpText,
            hintText: l10n.pickDate,
            suffixIcon: const Icon(Icons.event_outlined),
          ),
          onTap: () => _pickCustomDate(controller),
          validator: (value) => field.required && (value ?? '').isEmpty ? l10n.required : null,
        );
      default:
        final number = field.type == 'number';
        return TextFormField(
          controller: _customText.putIfAbsent(field.key, TextEditingController.new),
          keyboardType: number ? _decimal : TextInputType.text,
          maxLength: number ? null : 1000,
          decoration: InputDecoration(labelText: label, helperText: field.helpText),
          validator: (value) {
            final text = (value ?? '').trim();
            if (text.isEmpty) return field.required ? l10n.required : null;
            return number && double.tryParse(text) == null ? l10n.invalidNumber : null;
          },
        );
    }
  }
}

/// Searchable list of the project's BOQ items.
class _BoqPicker extends StatefulWidget {
  const _BoqPicker({required this.items});

  final List<BoqItemRef> items;

  @override
  State<_BoqPicker> createState() => _BoqPickerState();
}

class _BoqPickerState extends State<_BoqPicker> {
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final query = _query.trim().toLowerCase();
    final items = query.isEmpty
        ? widget.items
        : widget.items.where((i) => '${i.code} ${i.description}'.toLowerCase().contains(query)).toList();
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * 0.75,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
              child: TextField(
                autofocus: true,
                decoration: InputDecoration(labelText: l10n.searchBoq, prefixIcon: const Icon(Icons.search)),
                onChanged: (value) => setState(() => _query = value),
              ),
            ),
            Expanded(
              child: ListView.builder(
                itemCount: items.length,
                itemBuilder: (context, index) {
                  final item = items[index];
                  return ListTile(
                    title: Text(item.description, maxLines: 2, overflow: TextOverflow.ellipsis),
                    subtitle: Text([item.code, item.unit].where((s) => s.isNotEmpty).join('  |  ')),
                    onTap: () => Navigator.pop(context, item),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}
