// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Gujarati (`gu`).
class AppLocalizationsGu extends AppLocalizations {
  AppLocalizationsGu([String locale = 'gu']) : super(locale);

  @override
  String get appTitle => 'Ray Site';

  @override
  String get retry => 'ફરી પ્રયાસ કરો';

  @override
  String get cancel => 'રદ કરો';

  @override
  String get close => 'બંધ કરો';

  @override
  String get done => 'થઈ ગયું';

  @override
  String get remove => 'દૂર કરો';

  @override
  String get required => 'જરૂરી છે';

  @override
  String get openSettings => 'સેટિંગ્સ ખોલો';

  @override
  String somethingWentWrong(String error) {
    return 'કંઈક ખોટું થયું: $error';
  }

  @override
  String get serverTimeout =>
      'સર્વરે જવાબ આપવામાં ઘણો સમય લીધો. તમારું કનેક્શન તપાસો અને ફરી પ્રયાસ કરો.';

  @override
  String get serverUnreachable =>
      'RayERP સર્વર સાથે કનેક્ટ થઈ શકતું નથી. તમારું ઇન્ટરનેટ કનેક્શન તપાસો.';

  @override
  String get loginSubtitle =>
      'હાજરી પૂરવા માટે તમારા RayERP એકાઉન્ટથી સાઇન ઇન કરો.';

  @override
  String get email => 'ઇમેઇલ';

  @override
  String get password => 'પાસવર્ડ';

  @override
  String get showPassword => 'પાસવર્ડ બતાવો';

  @override
  String get hidePassword => 'પાસવર્ડ છુપાવો';

  @override
  String get signIn => 'સાઇન ઇન કરો';

  @override
  String get enterEmail => 'તમારો ઇમેઇલ દાખલ કરો';

  @override
  String get enterValidEmail => 'સાચો ઇમેઇલ દાખલ કરો';

  @override
  String get enterPassword => 'તમારો પાસવર્ડ દાખલ કરો';

  @override
  String get tabToday => 'આજે';

  @override
  String get tabHistory => 'ઇતિહાસ';

  @override
  String get tabLeave => 'રજા';

  @override
  String get tabTeam => 'ટીમ';

  @override
  String get tabApprovals => 'મંજૂરી';

  @override
  String get account => 'એકાઉન્ટ';

  @override
  String get profileAndSettings => 'પ્રોફાઇલ અને સેટિંગ્સ';

  @override
  String get signOut => 'સાઇન આઉટ';

  @override
  String get signedOutLocally =>
      'આ ફોનમાંથી સાઇન આઉટ થયું. સર્વર સેશન આપમેળે પૂરું થઈ જશે.';

  @override
  String get unsyncedTitle => 'એન્ટ્રી હજુ સિંક થઈ નથી';

  @override
  String unsyncedBody(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count હાજરી એન્ટ્રી હજુ સિંક થઈ નથી.',
      one: '1 હાજરી એન્ટ્રી હજુ સિંક થઈ નથી.',
    );
    return '$_temp0 તે આ ફોન પર સાચવેલી રહેશે અને ફરી સાઇન ઇન કરશો ત્યારે સિંક થશે.';
  }

  @override
  String goodMorning(String name) {
    return 'સુપ્રભાત, $name';
  }

  @override
  String goodAfternoon(String name) {
    return 'નમસ્તે, $name';
  }

  @override
  String goodEvening(String name) {
    return 'શુભ સાંજ, $name';
  }

  @override
  String get notCheckedIn => 'આજે તમે હજુ ચેક ઇન કર્યું નથી.';

  @override
  String get checkIn => 'ચેક ઇન';

  @override
  String get checkOut => 'ચેક આઉટ';

  @override
  String checkedInAt(String time) {
    return '$time વાગ્યે ચેક ઇન કર્યું';
  }

  @override
  String checkedInOfflineAt(String time) {
    return '$time વાગ્યે ચેક ઇન કર્યું (ઓફલાઇન, સિંક બાકી)';
  }

  @override
  String get doneForToday => 'આજનું કામ પૂરું';

  @override
  String get doneForTodayOffline => 'આજનું કામ પૂરું (ઓફલાઇન, સિંક બાકી)';

  @override
  String get privacyNote =>
      'તમારું લોકેશન અને સિક્કાવાળો ફોટો મંજૂરી આપનાર માટે તમારી હાજરી સાથે સેવ થાય છે. તમે ફોટો તમારી સાઇટના WhatsApp ગ્રુપમાં પણ મોકલી શકો છો.';

  @override
  String get addPhotoProof => 'ફોટો પુરાવો ઉમેરો';

  @override
  String get photoProofHint =>
      'ફોટા પર સમય અને લોકેશનનો સિક્કો લાગે છે અને તે તમારી હાજરી સાથે મોકલાય છે.';

  @override
  String get photoOfSite => 'સાઇટનો ફોટો';

  @override
  String get selfie => 'સેલ્ફી';

  @override
  String get photoRequired => 'હાજરી પૂરવા માટે ફોટો જરૂરી છે.';

  @override
  String get stepGps => 'ચોક્કસ GPS લોકેશન મેળવી રહ્યા છીએ...';

  @override
  String get stepCamera => 'કેમેરા ખુલી રહ્યો છે...';

  @override
  String get stepCheckingIn => 'ચેક ઇન થઈ રહ્યું છે...';

  @override
  String get stepCheckingOut => 'ચેક આઉટ થઈ રહ્યું છે...';

  @override
  String get stepStamping => 'ફોટા પર સિક્કો લાગી રહ્યો છે...';

  @override
  String get stepSubmitting => 'સબમિટ થઈ રહ્યું છે...';

  @override
  String get locationNeeded => 'લોકેશન જરૂરી છે';

  @override
  String get savedOffline =>
      'ઇન્ટરનેટ નથી. આ ફોન પર સેવ થયું; તે આપમેળે સિંક થઈ જશે.';

  @override
  String pendingSync(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count એન્ટ્રી સિંક થવાની બાકી છે',
      one: '1 એન્ટ્રી સિંક થવાની બાકી છે',
    );
    return '$_temp0';
  }

  @override
  String get syncNow => 'હમણાં સિંક કરો';

  @override
  String syncedCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count ઓફલાઇન એન્ટ્રી સિંક થઈ.',
      one: '1 ઓફલાઇન એન્ટ્રી સિંક થઈ.',
    );
    return '$_temp0';
  }

  @override
  String syncRejected(String message) {
    return 'સર્વરે સ્વીકાર્યું નહીં: $message';
  }

  @override
  String pendingPhotos(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count ફોટા અપલોડ થવાના બાકી છે',
      one: '1 ફોટો અપલોડ થવાનો બાકી છે',
    );
    return '$_temp0';
  }

  @override
  String get sharePromptAttendance =>
      'આ ફોટો મંજૂરી માટે તમારી હાજરી સાથે મોકલાય છે. તમે તેને તમારી સાઇટના WhatsApp ગ્રુપમાં પણ મોકલી શકો છો.';

  @override
  String get checkInPhoto => 'ચેક ઇન ફોટો';

  @override
  String get checkOutPhoto => 'ચેક આઉટ ફોટો';

  @override
  String distanceFromSite(int meters) {
    return 'કાર્યસ્થળથી $meters મીટર';
  }

  @override
  String outsideSiteArea(int meters) {
    return 'કાર્યસ્થળના વિસ્તારની બહાર ($meters મીટર દૂર)';
  }

  @override
  String get locGpsOff => 'હાજરી પૂરવા માટે લોકેશન (GPS) ચાલુ કરો.';

  @override
  String get locBlocked =>
      'Ray Site માટે લોકેશનની પરવાનગી બંધ છે. હાજરી પૂરવા માટે એપ સેટિંગ્સમાં તેને ચાલુ કરો.';

  @override
  String get locPermissionNeeded =>
      'હાજરી પૂરવા માટે લોકેશનની પરવાનગી જરૂરી છે.';

  @override
  String get locPreciseNeeded =>
      'Ray Site ને તમારું ચોક્કસ લોકેશન જોઈએ છે. સેટિંગ્સમાં Ray Site માટે \"ચોક્કસ લોકેશન\" ચાલુ કરો.';

  @override
  String get locNoFix =>
      'GPS લોકેશન મળ્યું નહીં. ખુલ્લી જગ્યાએ જઈને ફરી પ્રયાસ કરો.';

  @override
  String get locUnverified =>
      'લોકેશન કેટલું ચોક્કસ છે તે જાણી શકાયું નહીં. ખુલ્લી જગ્યાએ જઈને ફરી પ્રયાસ કરો.';

  @override
  String locTooCoarse(int meters, int max) {
    return 'તમારું લોકેશન માત્ર આશરે $meters મીટર સુધી ચોક્કસ છે ($max મીટર કે વધુ સારું જોઈએ). બહાર અથવા બારી પાસે જઈને ફરી પ્રયાસ કરો.';
  }

  @override
  String get checkedInTitle => 'ચેક ઇન થયું';

  @override
  String get checkedOutTitle => 'ચેક આઉટ થયું';

  @override
  String get reportSubmittedTitle => 'રિપોર્ટ સબમિટ થયો';

  @override
  String get sharePrompt =>
      'આ ફોટો તમારી સાઇટના WhatsApp ગ્રુપમાં મોકલો. તે બીજે ક્યાંય અપલોડ થતો નથી.';

  @override
  String get shareToWhatsApp => 'WhatsApp પર મોકલો';

  @override
  String couldNotShare(String error) {
    return 'શેર કરી શકાયું નહીં: $error';
  }

  @override
  String get statusPresent => 'હાજર';

  @override
  String get statusLate => 'મોડું';

  @override
  String get statusHalfDay => 'અડધો દિવસ';

  @override
  String get statusAbsent => 'ગેરહાજર';

  @override
  String get approvalPending => 'મંજૂરી બાકી';

  @override
  String get approvalApproved => 'મંજૂર';

  @override
  String get approvalRejected => 'નામંજૂર';

  @override
  String get locationIn => 'ઇન';

  @override
  String get locationOut => 'આઉટ';

  @override
  String get mockLocation => 'ડિવાઇસે નકલી લોકેશન બતાવ્યું';

  @override
  String get openInMaps => 'મેપમાં ખોલો';

  @override
  String get noMapsApp =>
      'આ લોકેશન ખોલવા માટે કોઈ મેપ એપ કે બ્રાઉઝર મળ્યું નહીં.';

  @override
  String couldNotOpenMaps(String error) {
    return 'મેપ ખોલી શકાયો નહીં: $error';
  }

  @override
  String noteLabel(String note) {
    return 'નોંધ: $note';
  }

  @override
  String rejectedReason(String reason) {
    return 'નામંજૂર: $reason';
  }

  @override
  String get recordedOffline => 'ઓફલાઇન નોંધાયેલું';

  @override
  String overtimeShort(String duration) {
    return '+$duration ઓવરટાઇમ';
  }

  @override
  String get previousMonth => 'ગયો મહિનો';

  @override
  String get nextMonth => 'આવતો મહિનો';

  @override
  String get listView => 'યાદી';

  @override
  String get calendarView => 'કેલેન્ડર';

  @override
  String noAttendanceIn(String month) {
    return '$month માં કોઈ હાજરી નોંધાઈ નથી.';
  }

  @override
  String noAttendanceOn(String day) {
    return '$day ના રોજ કોઈ હાજરી નથી.';
  }

  @override
  String get request => 'વિનંતી';

  @override
  String get requestSent => 'વિનંતી મંજૂરી માટે મોકલાઈ.';

  @override
  String get summaryPresent => 'હાજર દિવસ';

  @override
  String get summaryLate => 'મોડું';

  @override
  String get summaryHalfDays => 'અડધા દિવસ';

  @override
  String get summaryTotalHours => 'કુલ કલાક';

  @override
  String get summaryOvertime => 'ઓવરટાઇમ';

  @override
  String get summaryPending => 'બાકી';

  @override
  String get exportMonth => 'મહિનાનો રિપોર્ટ મોકલો';

  @override
  String get exportPdf => 'PDF રિપોર્ટ';

  @override
  String get exportCsv => 'CSV (Excel / Sheets)';

  @override
  String get exportNothing => 'આ મહિને મોકલવા માટે કંઈ નથી.';

  @override
  String get legendLeave => 'રજા';

  @override
  String get requestTitle => 'હાજરીની વિનંતી';

  @override
  String get requestIntro =>
      'જે દિવસે તમે એપથી ચેક ઇન કરી શક્યા ન હોય તેના માટે. દરેક વિનંતી તમારા મેનેજર જુએ છે.';

  @override
  String get date => 'તારીખ';

  @override
  String get checkInTime => 'ચેક ઇનનો સમય';

  @override
  String get checkOutTime => 'ચેક આઉટનો સમય';

  @override
  String get notIncluded => 'સામેલ નથી';

  @override
  String get changeCheckOutTime => 'ચેક આઉટનો સમય બદલો';

  @override
  String get status => 'સ્થિતિ';

  @override
  String get reason => 'કારણ';

  @override
  String get requestReasonHint => 'એપમાં હાજરી કેમ ન પુરાઈ';

  @override
  String get requestReasonTooShort => 'તમારા મેનેજર માટે ટૂંકું કારણ લખો';

  @override
  String get checkOutAfterCheckIn => 'ચેક આઉટ, ચેક ઇન પછી હોવું જોઈએ.';

  @override
  String get sendForApproval => 'મંજૂરી માટે મોકલો';

  @override
  String pendingCount(int count) {
    return '$count બાકી';
  }

  @override
  String get nothingToReview =>
      'જોવા માટે કંઈ નથી. નવા ચેક ઇન અને વિનંતીઓ અહીં દેખાશે.';

  @override
  String get loadMore => 'વધુ બતાવો';

  @override
  String get reject => 'નામંજૂર કરો';

  @override
  String get approve => 'મંજૂર કરો';

  @override
  String get rejectTitle => 'હાજરી નામંજૂર કરો';

  @override
  String get shownToEmployee => 'કર્મચારીને દેખાશે';

  @override
  String get attendanceApproved => 'હાજરી મંજૂર થઈ.';

  @override
  String get attendanceRejected => 'હાજરી નામંજૂર થઈ.';

  @override
  String get noLocationManual => 'લોકેશન નથી: મેન્યુઅલ વિનંતી તરીકે મોકલાયું';

  @override
  String get employeeFallback => 'કર્મચારી';

  @override
  String get leaveTypeSick => 'બીમારી';

  @override
  String get leaveTypeVacation => 'વેકેશન';

  @override
  String get leaveTypePersonal => 'અંગત';

  @override
  String get leaveTypeMaternity => 'પ્રસૂતિ';

  @override
  String get leaveTypePaternity => 'પિતૃત્વ';

  @override
  String get leaveTypeEmergency => 'કટોકટી';

  @override
  String get myLeaves => 'મારી રજાની વિનંતીઓ';

  @override
  String get noLeaves => 'હજુ સુધી કોઈ રજાની વિનંતી નથી.';

  @override
  String get applyLeave => 'રજા માટે અરજી કરો';

  @override
  String get leaveStatusPending => 'બાકી';

  @override
  String get leaveStatusApproved => 'મંજૂર';

  @override
  String get leaveStatusRejected => 'નામંજૂર';

  @override
  String get leaveStatusCancelled => 'રદ';

  @override
  String leaveDays(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count દિવસ',
      one: '1 દિવસ',
    );
    return '$_temp0';
  }

  @override
  String get leaveType => 'રજાનો પ્રકાર';

  @override
  String get leaveDates => 'તારીખો';

  @override
  String get leaveReasonHint => 'રજાનું કારણ';

  @override
  String get leaveSubmitted => 'રજાની વિનંતી મોકલાઈ.';

  @override
  String get teamCheckedIn => 'ચેક ઇન';

  @override
  String get teamLate => 'મોડું';

  @override
  String get teamNotYet => 'હજુ નહીં';

  @override
  String teamOfTotal(int present, int total) {
    return '$total માંથી $present';
  }

  @override
  String get notCheckedInYet => 'હજુ ચેક ઇન કર્યું નથી';

  @override
  String get everyoneCheckedIn => 'બધાએ ચેક ઇન કરી લીધું છે.';

  @override
  String get nobodyCheckedIn => 'હજુ સુધી કોઈએ ચેક ઇન કર્યું નથી.';

  @override
  String get reportTitle => 'દૈનિક સાઇટ રિપોર્ટ';

  @override
  String get project => 'પ્રોજેક્ટ';

  @override
  String get noProjects =>
      'તમે હજુ કોઈ પ્રોજેક્ટમાં નથી. તમારા મેનેજરને ઉમેરવા કહો.';

  @override
  String get reportDate => 'રિપોર્ટની તારીખ';

  @override
  String get activities => 'થયેલું કામ';

  @override
  String get addActivity => 'કામ ઉમેરો';

  @override
  String get activityDescription => 'શું કામ થયું';

  @override
  String get category => 'શ્રેણી';

  @override
  String get hours => 'કલાક';

  @override
  String get invalidHours => 'કલાક દાખલ કરો, જેમ કે 2.5';

  @override
  String get catConstruction => 'બાંધકામ';

  @override
  String get catProcurement => 'ખરીદી';

  @override
  String get catDesign => 'ડિઝાઇન';

  @override
  String get catInspection => 'નિરીક્ષણ';

  @override
  String get catAdministrative => 'વહીવટી';

  @override
  String get catOther => 'અન્ય';

  @override
  String get blockers => 'અવરોધો';

  @override
  String get addBlocker => 'અવરોધ ઉમેરો';

  @override
  String get blockerDescription => 'કામમાં શું અવરોધ છે';

  @override
  String get severity => 'ગંભીરતા';

  @override
  String get sevLow => 'ઓછું';

  @override
  String get sevMedium => 'મધ્યમ';

  @override
  String get sevHigh => 'વધારે';

  @override
  String get sevCritical => 'ગંભીર';

  @override
  String get nextSteps => 'આગળનાં પગલાં (દરેક લાઇનમાં એક)';

  @override
  String get notes => 'નોંધ';

  @override
  String get addSitePhoto => 'સાઇટનો ફોટો ઉમેરો';

  @override
  String get sitePhotoAdded => 'સાઇટનો ફોટો ઉમેરાયો';

  @override
  String get submitReport => 'રિપોર્ટ સબમિટ કરો';

  @override
  String get reportNeedsActivity => 'ઓછામાં ઓછું એક કામ ઉમેરો.';

  @override
  String get reportSubmitted => 'રિપોર્ટ સબમિટ થયો.';

  @override
  String get employeeCode => 'કર્મચારી ID';

  @override
  String get role => 'ભૂમિકા';

  @override
  String get changePassword => 'પાસવર્ડ બદલો';

  @override
  String get currentPassword => 'હાલનો પાસવર્ડ';

  @override
  String get newPassword => 'નવો પાસવર્ડ';

  @override
  String get confirmPassword => 'નવો પાસવર્ડ ફરી દાખલ કરો';

  @override
  String get passwordTooShort => 'ઓછામાં ઓછા 6 અક્ષર';

  @override
  String get passwordsDontMatch => 'પાસવર્ડ મેળ ખાતા નથી';

  @override
  String get passwordChanged => 'પાસવર્ડ બદલાયો.';

  @override
  String get updatePassword => 'પાસવર્ડ અપડેટ કરો';

  @override
  String get reminders => 'રિમાઇન્ડર';

  @override
  String get checkoutReminder => 'ચેક આઉટ રિમાઇન્ડર';

  @override
  String get checkoutReminderHint => 'જો ચેક ઇનના 9 કલાક પછી પણ તમે ચેક ઇન હો';

  @override
  String get checkinReminder => 'રોજનું ચેક ઇન રિમાઇન્ડર';

  @override
  String checkinReminderHint(String time) {
    return '$time વાગ્યે, જો તમે પહેલેથી ચેક ઇન ન કર્યું હોય';
  }

  @override
  String get notificationsDenied =>
      'Ray Site માટે નોટિફિકેશન બંધ છે. ફોનની સેટિંગ્સમાં તેને ચાલુ કરો.';

  @override
  String get language => 'ભાષા';

  @override
  String get languageSystem => 'ફોનની ભાષા';

  @override
  String get reminderCheckoutTitle => 'હજુ ચેક ઇન છો?';

  @override
  String get reminderCheckoutBody =>
      'તમે 9 કલાક પહેલાં ચેક ઇન કર્યું હતું. સાઇટ છોડો ત્યારે Ray Site માં ચેક આઉટ કરો.';

  @override
  String get reminderCheckinTitle => 'Ray Site માં ચેક ઇન કરો';

  @override
  String get reminderCheckinBody => 'સાઇટ પર પહોંચીને આજની હાજરી પૂરો.';

  @override
  String get wordPending => 'બાકી';

  @override
  String get wordApproved => 'મંજૂર';

  @override
  String get wordRejected => 'નામંજૂર';

  @override
  String get wordFulfilled => 'પૂરું થયું';

  @override
  String get wordOpen => 'ખુલ્લું';

  @override
  String get wordAcknowledged => 'જોઈ લીધું';

  @override
  String get wordResolved => 'ઉકેલાયું';

  @override
  String get tierManagement => 'મેનેજમેન્ટ';

  @override
  String get tierTeamLeader => 'ટીમ લીડર';

  @override
  String get tierTeamMember => 'ટીમ સભ્ય';

  @override
  String get tierOffice => 'ઓફિસ';

  @override
  String get tierNotSet => 'સ્તર નક્કી નથી';

  @override
  String get tierLabel => 'સ્તર';

  @override
  String get reportsToLabel => 'રિપોર્ટ કરે છે';

  @override
  String reportsTo(String name) {
    return '$name ને રિપોર્ટ કરે છે';
  }

  @override
  String get sectionSite => 'સાઇટનું કામ';

  @override
  String get materialRequests => 'સામગ્રી વિનંતીઓ';

  @override
  String get materialRequestsHint => 'તમારી સાઇટ માટે સામગ્રી કે સાધનો માગો';

  @override
  String get safetyReports => 'સલામતી રિપોર્ટ';

  @override
  String get safetyReportsHint => 'જોખમ, માંડ બચેલા અકસ્માત અને ઈજાની જાણ કરો';

  @override
  String get announcements => 'જાહેરાતો';

  @override
  String get announcementsHint => 'મેનેજમેન્ટની સૂચનાઓ';

  @override
  String get announcementsHintManagement => 'બધાને કે એક ટીમને સૂચના મોકલો';

  @override
  String get myLeave => 'મારી રજા';

  @override
  String get myLeaveHint => 'રજા માટે અરજી કરો અને તમારી વિનંતીઓ જુઓ';

  @override
  String get poweredBy => 'Ray Infrastructures Pvt. Ltd. નું Ray Site';

  @override
  String get notifications => 'નોટિફિકેશન';

  @override
  String get markAllRead => 'બધું વાંચેલું કરો';

  @override
  String get noNotifications => 'કોઈ નવી સૂચના નથી.';

  @override
  String audienceTeamOf(String name) {
    return 'ટીમ $name';
  }

  @override
  String get audienceEveryone => 'બધા';

  @override
  String get audienceOneTeam => 'એક ટીમ';

  @override
  String get newAnnouncement => 'નવી જાહેરાત';

  @override
  String get noAnnouncements => 'હજુ કોઈ જાહેરાત નથી.';

  @override
  String get announcementSent => 'જાહેરાત મોકલાઈ.';

  @override
  String get noTeamLeaders =>
      'હજુ કોઈ ટીમ લીડર નથી. HR દરેક કર્મચારીની પ્રોફાઇલમાં સ્તર નક્કી કરે છે.';

  @override
  String get teamLeader => 'ટીમ લીડર';

  @override
  String peopleCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count લોકો',
      one: '1 વ્યક્તિ',
    );
    return '$_temp0';
  }

  @override
  String get announcementTitle => 'શીર્ષક';

  @override
  String get announcementBody => 'સંદેશ';

  @override
  String get sendAnnouncement => 'જાહેરાત મોકલો';

  @override
  String get urgent => 'તાત્કાલિક';

  @override
  String get urgentHint => 'આના વિના કામ અટક્યું છે કે અટકી જશે';

  @override
  String neededByOn(String day) {
    return '$day સુધીમાં જોઈએ';
  }

  @override
  String decidedBy(String name) {
    return '$name એ નક્કી કર્યું';
  }

  @override
  String get newRequest => 'નવી વિનંતી';

  @override
  String get noMaterialRequests => 'હજુ કોઈ સામગ્રી વિનંતી નથી.';

  @override
  String get rejectRequest => 'વિનંતી નામંજૂર કરો';

  @override
  String get markFulfilled => 'પૂરું થયું ગણો';

  @override
  String get requestSentToManagement => 'વિનંતી મેનેજમેન્ટને મોકલાઈ.';

  @override
  String get materialsNeeded => 'તમારે શું જોઈએ છે?';

  @override
  String get itemName => 'વસ્તુ';

  @override
  String get itemNameHint => 'જેમ કે સિમેન્ટ (OPC 53)';

  @override
  String get quantity => 'જથ્થો';

  @override
  String get unit => 'એકમ';

  @override
  String get unitHint => 'થેલી, નંગ, મીટર';

  @override
  String get addItem => 'વસ્તુ ઉમેરો';

  @override
  String get projectOptional => 'પ્રોજેક્ટ (વૈકલ્પિક)';

  @override
  String get neededBy => 'ક્યારે જોઈએ';

  @override
  String get notSet => 'નક્કી નથી';

  @override
  String get sendRequest => 'વિનંતી મોકલો';

  @override
  String get incHazard => 'જોખમ';

  @override
  String get incNearMiss => 'માંડ બચ્યા';

  @override
  String get incInjury => 'ઈજા';

  @override
  String get incPropertyDamage => 'મિલકતને નુકસાન';

  @override
  String get whereLabel => 'ક્યાં';

  @override
  String get whenLabel => 'ક્યારે';

  @override
  String acknowledgedBy(String name) {
    return '$name એ જોઈ લીધું';
  }

  @override
  String resolvedBy(String name) {
    return '$name એ ઉકેલ્યું';
  }

  @override
  String get reportIssue => 'સલામતી સમસ્યાની જાણ કરો';

  @override
  String get noSafetyReports => 'કોઈ સલામતી રિપોર્ટ નથી. સલામત રહો!';

  @override
  String get resolveIssue => 'સલામતી સમસ્યા ઉકેલો';

  @override
  String get whatWasDone => 'શું કરવામાં આવ્યું';

  @override
  String get resolve => 'ઉકેલો';

  @override
  String get acknowledge => 'જોઈ લીધું';

  @override
  String get whatHappened => 'શું થયું?';

  @override
  String get describeIssue => 'સમસ્યા વર્ણવો';

  @override
  String get describeIssueHint => 'શું, બરાબર ક્યાં, અને કોને જોખમ છે';

  @override
  String get addPhotoOptional => 'ફોટો ઉમેરો (વૈકલ્પિક)';

  @override
  String get photoSharedNotUploaded =>
      'સિક્કો લગાવી તમે WhatsApp પર મોકલો છો; અપલોડ થતો નથી';

  @override
  String get sendSafetyReport => 'સલામતી રિપોર્ટ મોકલો';

  @override
  String get safetyReportSent => 'સલામતી રિપોર્ટ મોકલાયો';

  @override
  String get tabAttendance => 'હાજરી';

  @override
  String get tabMaterials => 'સામગ્રી';

  @override
  String get tabSafety => 'સલામતી';

  @override
  String get rejectLeave => 'રજા નામંજૂર કરો';

  @override
  String get leaveApproved => 'રજા મંજૂર થઈ.';

  @override
  String get leaveRejected => 'રજા નામંજૂર થઈ.';

  @override
  String get tabDashboard => 'ડેશબોર્ડ';

  @override
  String get tabTimesheet => 'ટાઇમશીટ';

  @override
  String get tabSiteReports => 'સાઇટ રિપોર્ટ';

  @override
  String get tabMore => 'વધુ';

  @override
  String get todayHeading => 'આજે';

  @override
  String presentOfTotal(int total) {
    return '$total માંથી હાજર';
  }

  @override
  String get thisMonth => 'આ મહિને';

  @override
  String get lateDays => 'મોડા દિવસ';

  @override
  String get waitingOnYou => 'તમારી પાસે બાકી';

  @override
  String get openApprovals => 'મંજૂરી ખોલો';

  @override
  String get openSafetyIssues => 'ખુલ્લી સલામતી સમસ્યાઓ';

  @override
  String get presenceTrend => 'દરરોજ હાજર લોકો';

  @override
  String peakDay(int count, String day) {
    return 'સૌથી વધુ: $day ના રોજ $count';
  }

  @override
  String get noSiteReports => 'તમારી ટીમ તરફથી હજુ કોઈ સાઇટ રિપોર્ટ નથી.';

  @override
  String get nextStepsLabel => 'આગળ';

  @override
  String get exportTeamMonth => 'ટીમ રિપોર્ટ મોકલો';

  @override
  String get noTeamMembers => 'હજુ કોઈ તમને રિપોર્ટ કરતું નથી.';

  @override
  String get person => 'વ્યક્તિ';

  @override
  String daysShort(int count) {
    return '$count દિ';
  }

  @override
  String get quickActions => 'ઝડપી કામ';

  @override
  String get actionSiteReport => 'સાઇટ રિપોર્ટ';

  @override
  String get actionMaterials => 'સામગ્રી';

  @override
  String get actionSafety => 'સલામતી સમસ્યા';

  @override
  String get actionLeave => 'રજા';

  @override
  String get latestAnnouncement => 'તાજી જાહેરાત';

  @override
  String get seeAll => 'બધું જુઓ';

  @override
  String get legendToday => 'આજે';

  @override
  String get backToToday => 'આ મહિના પર પાછા';

  @override
  String get onLeaveThatDay => 'આ દિવસે મંજૂર રજા પર.';

  @override
  String get monthSummary => 'મહિનાનો સારાંશ';

  @override
  String get mobileNumber => 'મોબાઇલ નંબર';

  @override
  String get enterMobile => 'તમારો 10 અંકનો મોબાઇલ નંબર દાખલ કરો';

  @override
  String get sendCode => 'કોડ મોકલો';

  @override
  String get smsCode => 'SMS કોડ';

  @override
  String get emailCode => 'ઇમેઇલ કોડ';

  @override
  String get enterOtp => '6 અંકનો કોડ દાખલ કરો';

  @override
  String get verifyAndSignIn => 'ચકાસો અને સાઇન ઇન કરો';

  @override
  String get resendCode => 'કોડ ફરી મોકલો';

  @override
  String resendIn(int seconds) {
    return '$seconds સેકન્ડમાં ફરી મોકલો';
  }

  @override
  String get emailCodeInstead => 'તેના બદલે ઇમેઇલ પર કોડ મોકલો';

  @override
  String smsCodeSentTo(String phone) {
    return '$phone પર SMS દ્વારા કોડ મોકલ્યો';
  }

  @override
  String get emailCodeSent =>
      'જો આ નંબર નોંધાયેલ હશે, તો તેના ઇમેઇલ પર લોગિન કોડ મોકલવામાં આવ્યો છે.';

  @override
  String get usePasswordLogin => 'ઇમેઇલ અને પાસવર્ડથી સાઇન ઇન કરો';

  @override
  String get usePhoneLogin => 'મોબાઇલ નંબરથી સાઇન ઇન કરો';

  @override
  String get smsWrongCode => 'ખોટો કોડ. SMS તપાસીને ફરી પ્રયાસ કરો.';

  @override
  String get smsExpired => 'કોડની સમયમર્યાદા પૂરી થઈ ગઈ. નવો કોડ મોકલો.';

  @override
  String get smsTooMany =>
      'ઘણા બધા પ્રયાસો. પછીથી પ્રયાસ કરો અથવા ઇમેઇલ કોડ વાપરો.';

  @override
  String get smsFailed =>
      'ફોન નંબર ચકાસી શકાયો નહીં. ફરી પ્રયાસ કરો અથવા ઇમેઇલ કોડ વાપરો.';
}
