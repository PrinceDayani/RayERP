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
  String get checkOutOptional => 'ચેક આઉટ (વૈકલ્પિક)';

  @override
  String get checkOutOptionalHint =>
      'તમારી હાજરી પુરાઈ ગઈ છે. કલાકો નોંધાવવા હોય તો જ ચેક આઉટ કરો.';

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
  String get sharePrompt => 'આ ફોટો તમારી સાઇટના WhatsApp ગ્રુપમાં મોકલો.';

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
  String get passwordTooShort => 'ઓછામાં ઓછા 8 અક્ષર';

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
    return 'કામના દિવસોમાં $time વાગ્યે, જો તમે પહેલેથી ચેક ઇન ન કર્યું હોય';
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
      'ક્યારે અને ક્યાં લીધો તેનો સિક્કો લાગી રિપોર્ટ સાથે અપલોડ થાય છે';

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

  @override
  String get tsTabHours => 'કલાક';

  @override
  String get tsTabApprovals => 'ટાઇમશીટ';

  @override
  String get tsTabTeam => 'કામના કલાક';

  @override
  String get tsPreviousWeek => 'પાછલું અઠવાડિયું';

  @override
  String get tsNextWeek => 'આવતું અઠવાડિયું';

  @override
  String get tsThisWeek => 'આ અઠવાડિયું';

  @override
  String get tsStatusDraft => 'ડ્રાફ્ટ';

  @override
  String get tsStatusSubmitted => 'સબમિટ કર્યું';

  @override
  String get tsWeekTotal => 'અઠવાડિયાનો કુલ';

  @override
  String tsAttended(String hours) {
    return 'હાજરી $hours';
  }

  @override
  String get tsNoAttendance => 'હાજરીના કલાક નથી';

  @override
  String tsOverAttended(String attended) {
    return 'હાજરીના $attended કરતાં વધુ કલાક નોંધાયા છે. આ દિવસના કલાક તપાસો.';
  }

  @override
  String get tsLoggedWithoutAttendance =>
      'હાજરીના કલાક વગરના દિવસે કલાક નોંધાયા છે (ચેક ઇન કે ચેક આઉટ નથી). આ દિવસના કલાક તપાસો.';

  @override
  String get tsNoHours => 'કોઈ કલાક નોંધાયા નથી';

  @override
  String get tsTapDayToLog => 'તમારા કલાક નોંધવા કોઈ દિવસ પર ટૅપ કરો.';

  @override
  String get tsSubmitWeek => 'અઠવાડિયું સબમિટ કરો';

  @override
  String get tsSubmitTitle => 'આ અઠવાડિયું સબમિટ કરવું છે?';

  @override
  String tsSubmitBody(String hours, String week) {
    return '$week ના $hours મંજૂરી માટે તમારા ટીમ લીડર પાસે જશે. સમીક્ષા પહેલાં અઠવાડિયું પાછું ન લો ત્યાં સુધી તમે તેમાં ફેરફાર નહીં કરી શકો.';
  }

  @override
  String get tsSubmit => 'સબમિટ કરો';

  @override
  String get tsSubmitted => 'અઠવાડિયું તમારા ટીમ લીડરને મોકલ્યું.';

  @override
  String get tsRecallWeek => 'અઠવાડિયું પાછું લો';

  @override
  String get tsRecalled =>
      'અઠવાડિયું પાછું લીધું. હવે તમે તેમાં ફેરફાર કરી શકો છો.';

  @override
  String get tsLockedSubmitted =>
      'તમારા ટીમ લીડરની મંજૂરી બાકી છે. ફેરફાર કરવા અઠવાડિયું પાછું લો.';

  @override
  String get tsLockedApproved =>
      'મંજૂર થયું. આ અઠવાડિયામાં હવે ફેરફાર થઈ શકશે નહીં.';

  @override
  String get tsLocked => 'આ અઠવાડિયામાં ફેરફાર થઈ શકશે નહીં.';

  @override
  String tsSubmittedAt(String time) {
    return '$time એ સબમિટ કર્યું';
  }

  @override
  String get tsAddProject => 'પ્રોજેક્ટ ઉમેરો';

  @override
  String get tsNoEntries =>
      'આ દિવસે કોઈ કલાક નોંધાયા નથી. શરૂ કરવા પ્રોજેક્ટ ઉમેરો.';

  @override
  String get tsTask => 'કાર્ય (વૈકલ્પિક)';

  @override
  String get tsNoTask => 'કોઈ ચોક્કસ કાર્ય નહીં';

  @override
  String get tsChooseTask => 'કાર્ય પસંદ કરો';

  @override
  String get tsDescription => 'તમે શું કામ કર્યું? (વૈકલ્પિક)';

  @override
  String get tsLessHours => 'અડધો કલાક ઓછો';

  @override
  String get tsMoreHours => 'અડધો કલાક વધુ';

  @override
  String get tsDayTotal => 'દિવસનો કુલ';

  @override
  String get tsDayOver24 => 'એક દિવસમાં 24 કલાકથી વધુ ન હોઈ શકે.';

  @override
  String get tsSaveHours => 'કલાક સેવ કરો';

  @override
  String get tsSaved => 'કલાક સેવ થયા.';

  @override
  String get tsDiscardTitle => 'ફેરફારો છોડી દેવા છે?';

  @override
  String get tsDiscardBody => 'આ દિવસના તમારા ફેરફારો સેવ થયા નથી.';

  @override
  String get tsDiscard => 'છોડી દો';

  @override
  String get tsKeepEditing => 'ફેરફાર ચાલુ રાખો';

  @override
  String get tsConnectToSave =>
      'ઇન્ટરનેટ કનેક્શન નથી. સેવ કરવા ઇન્ટરનેટ સાથે જોડાઓ.';

  @override
  String get tsErrWeekLocked =>
      'આ અઠવાડિયું સબમિટ કે મંજૂર થઈ ગયું છે, તેથી તેમાં ફેરફાર થઈ શકશે નહીં.';

  @override
  String get tsErrProjectNotAllowed =>
      'તમે આ પ્રોજેક્ટ પર કલાક નોંધી શકતા નથી. તમને તેમાં ઉમેરવા તમારા મેનેજરને કહો.';

  @override
  String get tsErrNoEmployee =>
      'તમારું ખાતું કોઈ કર્મચારી રેકોર્ડ સાથે જોડાયેલું નથી. HR ને તે જોડવા કહો.';

  @override
  String get tsChooseProject => 'પ્રોજેક્ટ પસંદ કરો';

  @override
  String get tsSearchProjects => 'પ્રોજેક્ટ શોધો';

  @override
  String get tsSearchHint => 'શોધવા 2 કે વધુ અક્ષરો લખો';

  @override
  String get tsNoProjectsHint =>
      'તમે હજી કોઈ પ્રોજેક્ટ ટીમમાં નથી. તમને પ્રોજેક્ટ ટીમમાં ઉમેરવા તમારા પ્રોજેક્ટ મેનેજરને કહો.';

  @override
  String get tsErrWeekNotSubmitted =>
      'આ અઠવાડિયું હવે મંજૂરી માટે બાકી નથી. રિફ્રેશ કરવા નીચે ખેંચો.';

  @override
  String tsNoProjectsFound(String query) {
    return '$query માટે કોઈ પ્રોજેક્ટ મળ્યો નથી.';
  }

  @override
  String get tsNothingSubmitted =>
      'કોઈ ટાઇમશીટ બાકી નથી. સબમિટ થયેલાં અઠવાડિયાં અહીં દેખાશે.';

  @override
  String get tsNoTeamWeeks => 'આ અઠવાડિયાની હજી કોઈ ટાઇમશીટ નથી.';

  @override
  String get tsRejectTitle => 'ટાઇમશીટ નામંજૂર કરો';

  @override
  String get tsReasonTooShort => 'ઓછામાં ઓછા 3 અક્ષરોનું કારણ લખો';

  @override
  String get tsApproved => 'ટાઇમશીટ મંજૂર થઈ.';

  @override
  String get tsRejected => 'ટાઇમશીટ નામંજૂર થઈ.';

  @override
  String get tsHoursWorked => 'કામના કલાક';

  @override
  String get tsAbsentHint =>
      'ગેરહાજરીમાં વીતેલા દિવસો ગણાય છે (રવિવાર સિવાય) જેમાં ન હાજરી છે, ન મંજૂર રજા.';

  @override
  String get errSessionExpired =>
      'તમારું સેશન પૂરું થઈ ગયું છે. કૃપા કરીને ફરીથી સાઇન ઇન કરો.';

  @override
  String get errNotAllowed => 'તમને આ કરવાની પરવાનગી નથી.';

  @override
  String get errTooManyRequests =>
      'ઘણા બધા પ્રયાસો થયા. કૃપા કરીને એક મિનિટ રાહ જોઈ ફરી પ્રયાસ કરો.';

  @override
  String get errServer =>
      'સર્વરમાં સમસ્યા આવી. કૃપા કરીને થોડી મિનિટ પછી ફરી પ્રયાસ કરો.';

  @override
  String get errUnexpectedReply =>
      'ઍપ સર્વરનો જવાબ વાંચી શકી નહીં. કૃપા કરીને ફરી પ્રયાસ કરો અથવા ઍપ અપડેટ કરો.';

  @override
  String syncRequestedCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other:
          '$count દિવસોની હાજરી 24 કલાક પછી સર્વર પર પહોંચી, તેથી તેમને હાજરી વિનંતી તરીકે મોકલવામાં આવી.',
      one: '1 દિવસની હાજરી 24 કલાક પછી સર્વર પર પહોંચી, તેથી તેને હાજરી વિનંતી તરીકે મોકલવામાં આવી.',
    );
    return '$_temp0';
  }

  @override
  String syncNeedsActionCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count ચેક ઇન સ્વીકારાયા નથી. આજની સ્ક્રીન જુઓ.',
      one: '1 ચેક ઇન સ્વીકારાયું નથી. આજની સ્ક્રીન જુઓ.',
    );
    return '$_temp0';
  }

  @override
  String get refusedTitle => 'સર્વરે સ્વીકાર્યું નથી';

  @override
  String get refusedHint =>
      'તેમને તમારા મંજૂરી આપનાર માટે હાજરી વિનંતી તરીકે મોકલો, અથવા કાઢી નાખો.';

  @override
  String refusedCheckIn(String when) {
    return 'ચેક ઇન · $when';
  }

  @override
  String refusedCheckOut(String when) {
    return 'ચેક આઉટ · $when';
  }

  @override
  String get refusedRequestNote =>
      'Ray Site ઍપમાં હાજરી પૂરી હતી; સર્વરે તેને સ્વીકારી નથી.';

  @override
  String get sendAsRequest => 'વિનંતી તરીકે મોકલો';

  @override
  String get markDiscard => 'કાઢી નાખો';

  @override
  String get discardMarksTitle => 'આ એન્ટ્રી કાઢી નાખવી છે?';

  @override
  String get discardMarksBody =>
      'તે આ ફોનમાંથી દૂર થશે અને મોકલવામાં આવશે નહીં.';

  @override
  String get recoverFinishing => 'અધૂરું રહેલું ચેક ઇન પૂરું થઈ રહ્યું છે…';

  @override
  String get recoverTitle => 'અધૂરી હાજરી';

  @override
  String recoverCheckInBody(String time) {
    return '$time વાગ્યે તમારું ચેક ઇન ફોટો સેવ થાય તે પહેલાં અટકી ગયું. તેને પૂરું કરવા માટે હમણાં ફોટો લો.';
  }

  @override
  String recoverCheckOutBody(String time) {
    return '$time વાગ્યે તમારું ચેક આઉટ ફોટો સેવ થાય તે પહેલાં અટકી ગયું. તેને પૂરું કરવા માટે હમણાં ફોટો લો.';
  }

  @override
  String get recoverDiscarded =>
      'પહેલાનું અધૂરું ચેક ઇન કાઢી નાખવામાં આવ્યું. કૃપા કરીને ફરીથી હાજરી પૂરો.';

  @override
  String get markTakePhoto => 'ફોટો લો';

  @override
  String todayFromPhone(String time) {
    return 'આ ફોનમાં સેવ થયેલી માહિતી ($time). સર્વર સાથે જોડાતાં અપડેટ થશે.';
  }

  @override
  String checkedInYesterdayAt(String time) {
    return 'ગઈકાલે $time વાગ્યે ચેક ઇન કર્યું';
  }

  @override
  String get officeNoProject => 'ઑફિસ (કોઈ પ્રોજેક્ટ નહીં)';

  @override
  String projectNamed(String name) {
    return 'પ્રોજેક્ટ: $name';
  }

  @override
  String get chooseProject => 'આ ચેક ઇન કયા પ્રોજેક્ટમાં ઉમેરવું';

  @override
  String get projectsUnavailable =>
      'પ્રોજેક્ટ લોડ થઈ શક્યા નહીં. તમારું કનેક્શન તપાસી ફરી પ્રયાસ કરો.';

  @override
  String get locSendRequestInstead => 'તેના બદલે વિનંતી મોકલો';

  @override
  String get locRequestNote =>
      'હું જ્યાં કામ કરું છું ત્યાં GPS ચોક્કસ લોકેશન મેળવી શક્યું નહીં, તેથી હું આ વિનંતી મોકલું છું.';

  @override
  String sitePhotoLimit(int count) {
    return 'તમે $count સુધી વધુ ફોટા ઉમેરી શકો છો.';
  }

  @override
  String get sitePhotos => 'સાઇટ ફોટા';

  @override
  String extraPhotosAdded(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count વધુ ફોટા ઉમેરાયા; તે તમારી હાજરી સાથે અપલોડ થશે.',
      one: '1 વધુ ફોટો ઉમેરાયો; તે તમારી હાજરી સાથે અપલોડ થશે.',
    );
    return '$_temp0';
  }

  @override
  String get addMorePhotos => 'વધુ ફોટો ઉમેરો';

  @override
  String photosSwipe(int count) {
    return '$count ફોટા - દરેક જોવા સ્વાઇપ કરો';
  }

  @override
  String get editReportTitle => 'દૈનિક રિપોર્ટ બદલો';

  @override
  String get myReports => 'મારા રિપોર્ટ';

  @override
  String get myReportsEmpty => 'તમે હજી સુધી કોઈ દૈનિક રિપોર્ટ મોકલ્યો નથી.';

  @override
  String get reportExistsForDay =>
      'આ પ્રોજેક્ટ માટે આ દિવસનો રિપોર્ટ તમે પહેલેથી મોકલી દીધો છે.';

  @override
  String get reportExistsAcknowledged =>
      'આ દિવસનો તમારો રિપોર્ટ જોઈ લેવાયો છે, હવે તેમાં ફેરફાર થઈ શકશે નહીં.';

  @override
  String get editIt => 'તેમાં ફેરફાર કરો';

  @override
  String get viewIt => 'જુઓ';

  @override
  String get openExistingReportTitle => 'રિપોર્ટ પહેલેથી મોકલાયો છે';

  @override
  String get openExistingReportBody =>
      'આ પ્રોજેક્ટ માટે આ દિવસનો રિપોર્ટ પહેલેથી છે. ફેરફાર કરવા તેને ખોલવો છે? અહીં લખેલું તે રિપોર્ટથી બદલાઈ જશે; તમારા નવા ફોટા રહેશે.';

  @override
  String get openReport => 'રિપોર્ટ ખોલો';

  @override
  String get editingReport => 'તમે મોકલેલા રિપોર્ટમાં ફેરફાર કરી રહ્યા છો.';

  @override
  String get saveChanges => 'ફેરફાર સાચવો';

  @override
  String get reportUpdated => 'રિપોર્ટ અપડેટ થયો.';

  @override
  String get sectionWeather => 'હવામાન';

  @override
  String get weatherClear => 'ખુલ્લું';

  @override
  String get weatherCloudy => 'વાદળછાયું';

  @override
  String get weatherRain => 'વરસાદ';

  @override
  String get weatherHeavyRain => 'ભારે વરસાદ';

  @override
  String get weatherRemarks => 'હવામાન વિશે નોંધ';

  @override
  String get sectionManpower => 'માનવબળ';

  @override
  String get addTrade => 'કામનો પ્રકાર ઉમેરો';

  @override
  String get trade => 'કામનો પ્રકાર';

  @override
  String get tradeMason => 'કડિયા';

  @override
  String get tradeCarpenter => 'સુથાર';

  @override
  String get tradeBarBender => 'સળિયા બાંધનાર';

  @override
  String get tradeHelper => 'હેલ્પર';

  @override
  String get tradeOperator => 'ઓપરેટર';

  @override
  String get tradeSupervisor => 'સુપરવાઇઝર';

  @override
  String get tradeEngineer => 'એન્જિનિયર';

  @override
  String get ownCount => 'પોતાના કર્મચારી';

  @override
  String get subcontractorCount => 'કોન્ટ્રાક્ટરના';

  @override
  String workersCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count કામદારો',
      one: '1 કામદાર',
    );
    return '$_temp0';
  }

  @override
  String get invalidCount => 'પૂર્ણ સંખ્યા લખો';

  @override
  String get sectionEquipment => 'મશીનો અને સાધનો';

  @override
  String get addEquipment => 'મશીન ઉમેરો';

  @override
  String get equipmentName => 'મશીન અથવા સાધન';

  @override
  String get workingHours => 'ચાલુ કલાક';

  @override
  String get idleHours => 'બંધ કલાક';

  @override
  String get equipmentHoursTooMany => 'ચાલુ અને બંધ કલાક મળીને 24 થી વધુ છે.';

  @override
  String get sectionMaterialsReceived => 'આવેલી સામગ્રી';

  @override
  String get sectionMaterialsConsumed => 'વપરાયેલી સામગ્રી';

  @override
  String get addMaterial => 'સામગ્રી ઉમેરો';

  @override
  String get sectionHindrances => 'કામમાં અડચણો';

  @override
  String get addHindrance => 'અડચણ ઉમેરો';

  @override
  String get hindranceDescription => 'કામ શા કારણે અટક્યું';

  @override
  String get fromTime => 'થી';

  @override
  String get toTime => 'સુધી';

  @override
  String get cause => 'કારણ';

  @override
  String get causeClient => 'ક્લાયન્ટ';

  @override
  String get causeWeather => 'હવામાન';

  @override
  String get causeMaterial => 'સામગ્રી';

  @override
  String get causeLabour => 'મજૂર';

  @override
  String get causeEquipment => 'મશીન';

  @override
  String get causeDesign => 'ડિઝાઇન / ડ્રોઇંગ';

  @override
  String hindranceTimesInvalid(int number) {
    return 'અડચણ $number: બંને સમય પસંદ કરો; \"સુધી\"નો સમય \"થી\" પછી હોવો જોઈએ.';
  }

  @override
  String get sectionSafety => 'સલામતી અંગેની નોંધ';

  @override
  String get safetyObservationsHint =>
      'જોયેલાં અસલામત કામ કે પરિસ્થિતિ, ટૂલબોક્સ ટૉક';

  @override
  String get sectionTemplate => 'પ્રોજેક્ટ રિપોર્ટ ફોર્મ';

  @override
  String get templateLoadFailed =>
      'આ પ્રોજેક્ટનું રિપોર્ટ ફોર્મ લોડ થઈ શક્યું નહીં.';

  @override
  String templateNeedsCategories(String categories) {
    return 'આ પ્રોજેક્ટમાં આ શ્રેણીઓમાં કામ લખવું જરૂરી છે: $categories';
  }

  @override
  String get templateNeedsBlockers =>
      'આ પ્રોજેક્ટમાં ઓછામાં ઓછો એક અવરોધ લખવો જરૂરી છે.';

  @override
  String get templateNeedsNextSteps =>
      'આ પ્રોજેક્ટમાં ઓછામાં ઓછું એક આગળનું પગલું લખવું જરૂરી છે.';

  @override
  String get templateNeedsFinancials =>
      'આ પ્રોજેક્ટમાં ચુકવણી અથવા બિલ લખવાં જરૂરી છે.';

  @override
  String templateNeedsPhoto(String field) {
    return '$field: નીચે સાઇટ ફોટો ઉમેરો.';
  }

  @override
  String get sectionFinancials => 'ચુકવણી અને બિલ';

  @override
  String get paymentsProcessed => 'કરેલી ચુકવણી';

  @override
  String get invoicesReceived => 'મળેલાં બિલ';

  @override
  String get vendor => 'વેપારી';

  @override
  String get paymentReference => 'ચુકવણી સંદર્ભ';

  @override
  String get invalidNumber => 'સંખ્યા લખો';

  @override
  String get photoFieldHint => 'તેને નીચે સાઇટ ફોટામાં ઉમેરો.';

  @override
  String get pickDate => 'તારીખ પસંદ કરો';

  @override
  String get pickBoqItem => 'BOQ આઇટમ સાથે જોડો';

  @override
  String get searchBoq => 'BOQ આઇટમ શોધો';

  @override
  String get unlinkBoq => 'BOQ સાથે જોડાયેલું નથી';

  @override
  String get quantityDone => 'થયેલા કામનો જથ્થો';

  @override
  String get quantityDoneHint => 'જેમ કે 20 ઘન મીટર PCC';

  @override
  String get sectionNotes => 'આગળનાં પગલાં અને નોંધ';

  @override
  String photosAlreadyAttached(int count) {
    return '$count રિપોર્ટમાં પહેલેથી';
  }

  @override
  String photosLimit(int max) {
    return 'વધુમાં વધુ $max ફોટા';
  }

  @override
  String get photoNoLocation => 'લોકેશન મળ્યું નહીં';

  @override
  String get photoSavedWithoutLocation =>
      'GPS મળ્યું નહીં: ફોટો રાખ્યો છે અને તેના પર \"location unavailable\" લખાશે.';

  @override
  String get photosRetryHint => 'નેટવર્ક મળતાં જ તે આપમેળે અપલોડ થશે.';

  @override
  String get photoNotUploaded => 'ફોટો અપલોડ થયો નહીં';

  @override
  String get dismiss => 'જવા દો';

  @override
  String get reportSavedPhotosUploading =>
      'રિપોર્ટ સચવાયો. ફોટા અપલોડ થઈ રહ્યા છે.';

  @override
  String get safetyReportSentPhotosUploading =>
      'સલામતી રિપોર્ટ મોકલાયો. ફોટા અપલોડ થઈ રહ્યા છે.';

  @override
  String get photosUploadFailed =>
      'કેટલાક ફોટા હજી અપલોડ થઈ શક્યા નથી. રિપોર્ટ યાદીમાંથી ફરી પ્રયાસ કરો.';

  @override
  String get sharePromptReport =>
      'તમારા ફોટા RayERP માં રિપોર્ટ સાથે સચવાયા છે. તમે તેને તમારી સાઇટના WhatsApp ગ્રુપમાં પણ મોકલી શકો છો.';

  @override
  String get unsentFormTitle => 'આ ફોર્મ રાખવું છે?';

  @override
  String get unsentFormBody =>
      'આ હજી મોકલાયું નથી. પછી પૂરું કરવા ડ્રાફ્ટ રાખો, અથવા કાઢી નાખો.';

  @override
  String get keepDraft => 'ડ્રાફ્ટ રાખો';

  @override
  String get discardDraft => 'કાઢી નાખો';

  @override
  String get draftRestored => 'તમારો ન મોકલાયેલો ડ્રાફ્ટ પાછો લાવ્યો.';

  @override
  String get reportDetailTitle => 'દૈનિક રિપોર્ટ';

  @override
  String get editReport => 'રિપોર્ટ બદલો';

  @override
  String get wordSubmitted => 'મોકલાયો';

  @override
  String get wordDraft => 'ડ્રાફ્ટ';

  @override
  String get wordInvestigating => 'તપાસ ચાલુ છે';

  @override
  String get wordClosed => 'બંધ';

  @override
  String get wordReceived => 'મળી ગયું';

  @override
  String photoTakenAt(String time) {
    return '$time એ લીધેલો';
  }

  @override
  String incidentPhotoCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count ફોટા',
      one: '1 ફોટો',
    );
    return '$_temp0';
  }

  @override
  String get cancelRequest => 'વિનંતી રદ કરો';

  @override
  String get cancelRequestConfirm =>
      'આ વિનંતી પાછી ખેંચવી છે? મેનેજમેન્ટને તે હવે દેખાશે નહીં.';

  @override
  String get keepIt => 'ના, રહેવા દો';

  @override
  String get requestCancelled => 'વિનંતી રદ કરી.';

  @override
  String get markReceived => 'મળી ગયું નોંધો';

  @override
  String get receivedNoteLabel =>
      'નોંધ (વૈકલ્પિક): શું આવ્યું, કંઈ ઓછું તો નથી';

  @override
  String get materialsMarkedReceived => 'મળી ગયું તરીકે નોંધાયું.';

  @override
  String receivedNoteLine(String note) {
    return 'મળતી વખતે: $note';
  }

  @override
  String get fixHighlighted => 'લાલ રંગમાં દેખાતાં ફીલ્ડ સુધારો.';

  @override
  String get leaveBalanceTitle => 'રજાનું બેલેન્સ';

  @override
  String leaveBalanceLeft(String left, String total) {
    return '$totalમાંથી $left બાકી';
  }

  @override
  String leaveBalanceDetail(String used, String pending) {
    return 'લીધેલી $used  |  મંજૂરી બાકી $pending';
  }

  @override
  String leaveDaysFraction(String count) {
    return '$count દિવસ';
  }

  @override
  String get halfDay => 'અડધો દિવસ';

  @override
  String get halfDayFirst => 'પહેલો ભાગ';

  @override
  String get halfDaySecond => 'બીજો ભાગ';

  @override
  String get halfDayFirstLabel => 'અડધો દિવસ (પહેલો ભાગ)';

  @override
  String get halfDaySecondLabel => 'અડધો દિવસ (બીજો ભાગ)';

  @override
  String get leaveCounting => 'રજાના દિવસો ગણાય છે...';

  @override
  String leaveCharged(String days) {
    return 'રજાના દિવસો: $days';
  }

  @override
  String leaveWeeklyOffsFree(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count સાપ્તાહિક રજાઓ ગણાઈ નથી',
      one: '1 સાપ્તાહિક રજા ગણાઈ નથી',
    );
    return '$_temp0';
  }

  @override
  String leaveHolidaysFree(String names) {
    return 'આ જાહેર રજાઓ ગણાઈ નથી: $names';
  }

  @override
  String get leaveAllDaysCount =>
      'સાપ્તાહિક રજા અને જાહેર રજા પણ રજાના દિવસોમાં ગણાય છે.';

  @override
  String get leaveOnlyDaysOff =>
      'આ બધી તારીખો સાપ્તાહિક રજા કે જાહેર રજાની છે. કામના દિવસો પસંદ કરો.';

  @override
  String leaveOverBalance(String left) {
    return 'આ આ રજાના બાકી $left દિવસ કરતાં વધુ છે. નિર્ણય તમારા મેનેજર કરશે.';
  }

  @override
  String get leaveCountFailed =>
      'અત્યારે દિવસો ગણી શકાયા નથી. મોકલશો ત્યારે ગણાશે.';

  @override
  String get cancelLeave => 'રજા રદ કરો';

  @override
  String get cancelLeaveTitle => 'આ રજા રદ કરવી છે?';

  @override
  String get cancelLeaveBody =>
      'તમારા મેનેજરને જાણ કરાશે. તમે પછી ફરી અરજી કરી શકો છો.';

  @override
  String get keepLeave => 'રજા રાખો';

  @override
  String get leaveCancelled => 'રજા રદ થઈ.';

  @override
  String get reasonOptional => 'કારણ (વૈકલ્પિક)';

  @override
  String get selectForBulk => 'પસંદ કરો';

  @override
  String get selectAll => 'બધું પસંદ કરો';

  @override
  String get clearSelection => 'પસંદગી હટાવો';

  @override
  String selectedCount(int count) {
    return '$count પસંદ કર્યા';
  }

  @override
  String approveSelected(int count) {
    return 'મંજૂર કરો ($count)';
  }

  @override
  String rejectSelected(int count) {
    return 'નામંજૂર કરો ($count)';
  }

  @override
  String rejectSelectedTitle(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count વિનંતીઓ નામંજૂર કરો',
      one: '1 વિનંતી નામંજૂર કરો',
    );
    return '$_temp0';
  }

  @override
  String bulkDecided(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count વિનંતીઓ પર નિર્ણય થયો.',
      one: '1 વિનંતી પર નિર્ણય થયો.',
    );
    return '$_temp0';
  }

  @override
  String bulkPartlyDecided(int done, int failed, String reason) {
    return '$done પર નિર્ણય થયો, $failed પર નહીં. $reason';
  }

  @override
  String get noAttendanceToReview =>
      'કોઈ ચેક ઇન બાકી નથી. નવા ચેક ઇન અને હાજરી વિનંતીઓ અહીં દેખાશે.';

  @override
  String get noLeaveToReview => 'કોઈ રજાની વિનંતી બાકી નથી.';

  @override
  String get noMaterialsToReview => 'કોઈ સામગ્રીની વિનંતી બાકી નથી.';

  @override
  String get noIncidentsToReview => 'કોઈ ખુલ્લો સલામતી રિપોર્ટ નથી.';

  @override
  String get teamOnLeave => 'રજા પર';

  @override
  String get teamOff => 'આજે રજા';

  @override
  String get teamWeeklyOff => 'સાપ્તાહિક રજા';

  @override
  String teamHoliday(String name) {
    return 'જાહેર રજા: $name';
  }

  @override
  String get markAttendance => 'હાજરી પૂરો';

  @override
  String get correctAttendance => 'સુધારો';

  @override
  String markAttendanceFor(String name) {
    return '$nameની હાજરી પૂરો';
  }

  @override
  String correctAttendanceFor(String name) {
    return '$nameની હાજરી સુધારો';
  }

  @override
  String get teamMarkIntro =>
      'જે પોતાના ફોનથી હાજરી ન પૂરી શકે તેમના માટે. બીજા મેનેજર તેને મંજૂર કરશે.';

  @override
  String get teamMarkReasonHint => 'તમે કેમ પૂરો છો, જેમ કે ફોન બગડ્યો છે';

  @override
  String get teamCorrectReasonHint => 'શું ખોટું હતું, જેમ કે ચેક આઉટ ભૂલી ગયા';

  @override
  String get teamMarkSent => 'સાચવ્યું. તે મંજૂરી માટે બીજા મેનેજર પાસે જશે.';

  @override
  String get legendHoliday => 'જાહેર રજા';

  @override
  String get legendWeeklyOff => 'સાપ્તાહિક રજા';

  @override
  String get channelReminders => 'હાજરી રિમાઇન્ડર';

  @override
  String get channelRemindersDescription => 'ચેક ઇન અને ચેક આઉટના રિમાઇન્ડર';

  @override
  String get channelAlerts => 'મંજૂરી અને અપડેટ';

  @override
  String get channelAlertsDescription =>
      'નવી મંજૂરીઓ, રજાના નિર્ણયો અને સૂચનાઓ';

  @override
  String get removeAnnouncementTitle => 'આ સૂચના હટાવવી છે?';

  @override
  String get removeAnnouncementBody => 'જેમને મોકલી હતી તે બધા માટે હટી જશે.';

  @override
  String get announcementRemoved => 'સૂચના હટાવી.';

  @override
  String get audienceMyTeam => 'મારી ટીમ';

  @override
  String get announcementsHintTeamLeader => 'સૂચનાઓ, અને તમારી ટીમને જાહેરાત';

  @override
  String get roleRoot => 'રૂટ (પૂરો એક્સેસ)';

  @override
  String get roleAdmin => 'એડમિન';

  @override
  String get roleManager => 'મેનેજર';

  @override
  String get roleEmployee => 'કર્મચારી';

  @override
  String get rolePending => 'મંજૂરીની રાહ';

  @override
  String get currentPasswordWrong => 'હાલનો પાસવર્ડ ખોટો છે.';

  @override
  String get noEmployeeTitle => 'ખાતું કોઈ કર્મચારી સાથે જોડાયેલું નથી';

  @override
  String get noEmployeeBody =>
      'હાજરી, રજા અને ટીમના ટેબ માટે કર્મચારી રેકોર્ડ જોઈએ. તમારું ખાતું જોડવા HRને કહો.';

  @override
  String get joinButton => 'પહેલી વાર? Ray Site સાથે જોડાઓ';

  @override
  String get joinTitle => 'Ray Site સાથે જોડાઓ';

  @override
  String get joinLoginIntro => 'HR એ આપેલો જોઇનિંગ ઇમેઇલ અને પાસવર્ડ દાખલ કરો.';

  @override
  String get joinEmail => 'જોઇનિંગ ઇમેઇલ';

  @override
  String get joinPassword => 'જોઇનિંગ પાસવર્ડ';

  @override
  String get joinContinue => 'આગળ વધો';

  @override
  String get joinWhoTitle => 'તમે કોણ છો?';

  @override
  String get joinWhoIntro => 'HR એ દાખલ કર્યું હોય તે રીતે તમારું નામ શોધો.';

  @override
  String get joinSearchLabel => 'તમારું નામ';

  @override
  String get joinSearchMin => 'તમારા નામના ઓછામાં ઓછા 3 અક્ષર લખો.';

  @override
  String get joinNoMatch =>
      'આ નામથી કોઈ મળ્યું નહીં. સ્પેલિંગ તપાસો અથવા HRને પૂછો.';

  @override
  String joinPhoneEnding(String digits) {
    return 'ફોન ••••$digits';
  }

  @override
  String get joinNoPhone => 'કોઈ ફોન નંબર નોંધાયેલ નથી';

  @override
  String get joinIsThisYou => 'શું આ તમે છો?';

  @override
  String get joinYesThisIsMe => 'હા, આ હું છું';

  @override
  String get joinSetLoginTitle => 'તમારું લોગિન બનાવો';

  @override
  String get joinSetLoginIntro =>
      'તમે આ જ ઇમેઇલ અને પાસવર્ડથી Ray Site માં સાઇન ઇન કરશો.';

  @override
  String get joinYourEmail => 'તમારો ઇમેઇલ';

  @override
  String get joinNotYou => 'તમે નથી?';

  @override
  String get joinSubmit => 'મંજૂરી માટે મોકલો';

  @override
  String get joinWaitingTitle => 'મંજૂરીની રાહ';

  @override
  String joinWaitingBody(String name) {
    return 'તમારા ટીમ લીડર $name ને ખાતરી કરવી પડશે કે આ તમે જ છો. તેઓ મંજૂરી આપે પછી તમે સાઇન ઇન કરી શકશો.';
  }

  @override
  String get joinWaitingBodyNoName =>
      'તમારા ટીમ લીડરને ખાતરી કરવી પડશે કે આ તમે જ છો. તેઓ મંજૂરી આપે પછી તમે સાઇન ઇન કરી શકશો.';

  @override
  String get joinCheckNow => 'હમણાં તપાસો';

  @override
  String get joinStillWaiting => 'હજી મંજૂરી મળી નથી. થોડી વાર પછી ફરી તપાસો.';

  @override
  String get joinNotApproved => 'મંજૂરી મળી નથી; તમારા ટીમ લીડરને પૂછો.';

  @override
  String get joinUseAnotherAccount => 'બીજા ખાતાથી સાઇન ઇન કરો';

  @override
  String get joinSessionEnded =>
      'જોઇનિંગનો સમય પૂરો થયો. જોઇનિંગ લોગિન ફરી દાખલ કરો.';

  @override
  String get errPhoneLoginDisabled =>
      'ફોનથી સાઇન ઇન બંધ છે. તમારા ઇમેઇલ અને પાસવર્ડથી સાઇન ઇન કરો.';

  @override
  String get errJoinInvalid =>
      'જોઇનિંગ ઇમેઇલ અથવા પાસવર્ડ ખોટો છે. જોઇનિંગ લોગિન માટે HRને પૂછો.';

  @override
  String get errJoiningDisabled => 'હાલમાં જોડાવાનું બંધ છે. HRને પૂછો.';

  @override
  String get errEmailInUse => 'આ ઇમેઇલ પહેલેથી વપરાયેલો છે.';

  @override
  String get errDeviceInUse => 'આ ફોન પહેલેથી બીજા ખાતા માટે વપરાય છે.';

  @override
  String get errDeviceLocked =>
      'આ ખાતું બીજા ફોન સાથે જોડાયેલું છે. તેને રીસેટ કરવા તમારા ટીમ લીડરને કહો.';

  @override
  String get errAccountPending =>
      'તમારા ટીમ લીડરે હજી તમારું ખાતું મંજૂર કર્યું નથી.';

  @override
  String get tabNewJoiners => 'નવા સભ્યો';

  @override
  String get noNewJoiners => 'કોઈ નવા સભ્ય રાહમાં નથી.';

  @override
  String joinerRequestedOn(String date) {
    return '$date ના રોજ વિનંતી કરી';
  }

  @override
  String get joinerApproved => 'મંજૂર. હવે તેઓ સાઇન ઇન કરી શકે છે.';

  @override
  String get joinerRejected => 'જોડાવાની વિનંતી નામંજૂર કરી.';

  @override
  String get rejectJoiner => 'નવા સભ્યને નામંજૂર કરો';

  @override
  String get resetPhone => 'ફોન રીસેટ કરો';

  @override
  String resetPhoneTitle(String name) {
    return '$name નો ફોન રીસેટ કરવો છે?';
  }

  @override
  String get resetPhoneBody =>
      'તેઓ જે આગલા ફોન પર સાઇન ઇન કરશે તેના પર તેમનું ખાતું ચાલશે. તેમની પાસે નવો ફોન હોય ત્યારે જ આ કરો.';

  @override
  String resetPhoneDone(String name) {
    return '$name નો ફોન રીસેટ થયો. તેઓ તેમના નવા ફોન પર સાઇન ઇન કરી શકે છે.';
  }

  @override
  String get errEmployeeNotFound =>
      'આ વ્યક્તિ હવે યાદીમાં નથી. ફરી શોધો અથવા HRને પૂછો.';

  @override
  String get errPasswordLength => '8 થી 128 અક્ષરનો પાસવર્ડ રાખો.';

  @override
  String get errEmailNotAllowed =>
      'જોઇનિંગ ઇમેઇલ નહીં, તમારો પોતાનો ઇમેઇલ દાખલ કરો.';

  @override
  String get errDeviceIdInvalid =>
      'આ ફોનની ઓળખ થઈ શકી નહીં. એપ બંધ કરીને ફરી ખોલો અને ફરી પ્રયાસ કરો.';

  @override
  String get errAlreadyClaimed =>
      'આ નામથી કોઈ પહેલેથી જોડાઈ ગયું છે. તમારા ટીમ લીડરને પૂછો.';

  @override
  String get errClaimDecided => 'આ નવા સભ્ય પર પહેલેથી નિર્ણય લેવાઈ ગયો છે.';

  @override
  String get errInvalidReason => 'કારણ તપાસો અને ફરી પ્રયાસ કરો.';

  @override
  String get shareErrorLog => 'એરર લોગ મોકલો';

  @override
  String get shareErrorLogHint =>
      'ઍપમાં ખામી આવે તો આ સપોર્ટને મોકલો. તેમાં ફક્ત ઍપની ભૂલો હોય છે.';

  @override
  String get errorLogEmpty => 'આ ફોન પર કોઈ ભૂલ નોંધાઈ નથી.';

  @override
  String joinReportsTo(String name) {
    return '$name ને રિપોર્ટ કરે છે';
  }

  @override
  String get errDayAlreadyRecorded =>
      'આ દિવસ પહેલેથી નોંધાયેલો છે. તેને સુધારવા માટે તમારા ટીમ લીડરને કહો.';

  @override
  String get errPayrollLocked =>
      'આ મહિનાનો પેરોલ મંજૂર થઈ ગયો છે. તેને બદલવા માટે HRને કહો.';

  @override
  String get appUpdateTitle => 'અપડેટ ઉપલબ્ધ છે';

  @override
  String appUpdateReady(String version) {
    return 'Ray Site નું વર્ઝન $version તૈયાર છે.';
  }

  @override
  String get appUpdateNow => 'અપડેટ કરો';

  @override
  String get appUpdateLater => 'પછી';

  @override
  String appUpdateDownloading(int percent) {
    return 'અપડેટ ડાઉનલોડ થઈ રહ્યું છે… $percent%';
  }

  @override
  String get appUpdateFailed => 'અપડેટ ડાઉનલોડ ન થઈ શક્યું. ફરી પ્રયાસ કરો.';

  @override
  String get appUpdateAllowInstall =>
      'Ray Site ને એપ્સ ઇન્સ્ટોલ કરવાની મંજૂરી આપો, પછી ફરી અપડેટ દબાવો.';

  @override
  String get tsAddWork => 'કામ ઉમેરો';

  @override
  String get tsWorkLabel => 'કામ';

  @override
  String get tsWorkLabelOptional => 'કામ (વૈકલ્પિક)';

  @override
  String get tsWorkLabelHint => 'દા.ત. સાઇટ સર્વે, ડ્રોઇંગ, ઓફિસનું કામ';

  @override
  String get tsWorkLabelRequired => 'તમે શું કામ કર્યું તે લખો';

  @override
  String get tsNoProject => 'કોઈ પ્રોજેક્ટ નથી';

  @override
  String get privacyPolicy => 'ગોપનીયતા નીતિ';

  @override
  String get termsOfUse => 'ઉપયોગની શરતો';

  @override
  String get support => 'સહાય';

  @override
  String get couldNotOpenPage =>
      'પેજ ખોલી શકાયું નહીં. ફોનમાં બ્રાઉઝર છે કે નહીં તે જુઓ.';

  @override
  String get deleteAccount => 'મારું એકાઉન્ટ કાઢી નાખો';

  @override
  String get deleteAccountHint => 'તમારું એકાઉન્ટ કાઢી નાખવાની વિનંતી કરો';

  @override
  String get deleteAccountIntro =>
      'તમારું Ray Site અને RayERP એકાઉન્ટ કાઢી નાખવાની વિનંતી મોકલો. વિનંતી પૂરી થાય ત્યાં સુધી એકાઉન્ટ ચાલુ રહેશે અને ત્યાં સુધી તમે તેને રદ કરી શકો છો. ત્યાર પછી તે પાછું મેળવી શકાશે નહીં.';

  @override
  String get deleteAccountErased =>
      'કાઢી નાખવામાં આવશે: તમારો લોગિન ઈમેલ, લોગિન ફોન નંબર અને પાસવર્ડ, આ ફોન સાથેનું જોડાણ અને તેનું નોટિફિકેશન ટોકન. આ ફોન પર બાકી રહેલી હાજરી પહેલાં મોકલી દો.';

  @override
  String get deleteAccountKept =>
      'કાયદા કે પગાર માટે જરૂરી હોય ત્યાં સુધી રાખવામાં આવશે: નોકરી, પગાર, હાજરી, રજા, ટાઇમશીટ અને સાઇટના રેકોર્ડ.';

  @override
  String get deleteAccountMore => 'એકાઉન્ટ કાઢી નાખવા વિશે વધુ વાંચો';

  @override
  String get deleteAccountPassword => 'ખાતરી માટે તમારો પાસવર્ડ';

  @override
  String get deleteAccountWrongPassword => 'પાસવર્ડ ખોટો છે.';

  @override
  String get deleteAccountSend => 'કાઢી નાખવાની વિનંતી મોકલો';

  @override
  String get deleteAccountSent => 'એકાઉન્ટ કાઢી નાખવાની વિનંતી મોકલાઈ ગઈ.';

  @override
  String deleteAccountPending(String date) {
    return 'તમે $date ના રોજ તમારું એકાઉન્ટ કાઢી નાખવાની વિનંતી કરી હતી. કામ પૂરું થાય ત્યારે અમે તમને ઈમેલ કરીશું.';
  }

  @override
  String get deleteAccountWithdraw => 'મારી વિનંતી રદ કરો';

  @override
  String get deleteAccountWithdrawn => 'એકાઉન્ટ કાઢી નાખવાની વિનંતી રદ થઈ.';

  @override
  String get photoGallery => 'ફોટો ગેલેરી';

  @override
  String get photoGalleryHint => 'છેલ્લા 7 દિવસના હાજરીના ફોટા';

  @override
  String photoGalleryNote(int days) {
    return 'ફોટા $days દિવસ રાખવામાં આવે છે, પછી કાઢી નાખવામાં આવે છે.';
  }

  @override
  String photoGalleryEmpty(int days) {
    return 'છેલ્લા $days દિવસમાં હાજરીનો કોઈ ફોટો નથી.';
  }

  @override
  String get myPhotos => 'મારા ફોટા';

  @override
  String get teamPhotos => 'ટીમના ફોટા';

  @override
  String get selectPhotos => 'પસંદ કરો';

  @override
  String photosSelected(int count) {
    return '$count પસંદ કર્યા';
  }

  @override
  String photoSelectLimit(int count) {
    return 'એક વખતે $count સુધી ફોટા પસંદ કરો.';
  }

  @override
  String get viewTogether => 'સાથે જુઓ';

  @override
  String get sharePhotos => 'શેર કરો';

  @override
  String get preparingPhotos => 'ફોટા તૈયાર થઈ રહ્યા છે...';

  @override
  String get sitePhoto => 'સાઇટ ફોટો';

  @override
  String photosCount(int count) {
    return 'ફોટા ($count)';
  }

  @override
  String addSitePhotos(int count, int max) {
    return 'સાઇટ ફોટા ઉમેરો ($count/$max)';
  }
}
