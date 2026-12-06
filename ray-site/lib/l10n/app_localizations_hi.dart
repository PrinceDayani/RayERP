// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Hindi (`hi`).
class AppLocalizationsHi extends AppLocalizations {
  AppLocalizationsHi([String locale = 'hi']) : super(locale);

  @override
  String get appTitle => 'Ray Site';

  @override
  String get retry => 'फिर से कोशिश करें';

  @override
  String get cancel => 'रद्द करें';

  @override
  String get close => 'बंद करें';

  @override
  String get done => 'हो गया';

  @override
  String get remove => 'हटाएँ';

  @override
  String get required => 'ज़रूरी है';

  @override
  String get openSettings => 'सेटिंग्स खोलें';

  @override
  String somethingWentWrong(String error) {
    return 'कुछ गलत हो गया: $error';
  }

  @override
  String get serverTimeout =>
      'सर्वर ने जवाब देने में बहुत समय लिया। अपना कनेक्शन जाँचें और फिर से कोशिश करें।';

  @override
  String get serverUnreachable =>
      'RayERP सर्वर से कनेक्ट नहीं हो पा रहा। अपना इंटरनेट कनेक्शन जाँचें।';

  @override
  String get loginSubtitle =>
      'हाज़िरी लगाने के लिए अपने RayERP खाते से साइन इन करें।';

  @override
  String get email => 'ईमेल';

  @override
  String get password => 'पासवर्ड';

  @override
  String get showPassword => 'पासवर्ड दिखाएँ';

  @override
  String get hidePassword => 'पासवर्ड छिपाएँ';

  @override
  String get signIn => 'साइन इन करें';

  @override
  String get enterEmail => 'अपना ईमेल डालें';

  @override
  String get enterValidEmail => 'सही ईमेल डालें';

  @override
  String get enterPassword => 'अपना पासवर्ड डालें';

  @override
  String get tabToday => 'आज';

  @override
  String get tabHistory => 'इतिहास';

  @override
  String get tabLeave => 'छुट्टी';

  @override
  String get tabTeam => 'टीम';

  @override
  String get tabApprovals => 'मंज़ूरी';

  @override
  String get account => 'खाता';

  @override
  String get profileAndSettings => 'प्रोफ़ाइल और सेटिंग्स';

  @override
  String get signOut => 'साइन आउट';

  @override
  String get signedOutLocally =>
      'इस फ़ोन से साइन आउट हो गया। सर्वर सेशन अपने आप खत्म हो जाएगा।';

  @override
  String get unsyncedTitle => 'एंट्री अभी सिंक नहीं हुई';

  @override
  String unsyncedBody(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count हाज़िरी एंट्री अभी सिंक नहीं हुई हैं।',
      one: '1 हाज़िरी एंट्री अभी सिंक नहीं हुई है।',
    );
    return '$_temp0 यह इस फ़ोन पर सुरक्षित रहेगी और दोबारा साइन इन करने पर सिंक होगी।';
  }

  @override
  String goodMorning(String name) {
    return 'सुप्रभात, $name';
  }

  @override
  String goodAfternoon(String name) {
    return 'नमस्ते, $name';
  }

  @override
  String goodEvening(String name) {
    return 'शुभ संध्या, $name';
  }

  @override
  String get notCheckedIn => 'आज आपने अभी तक चेक इन नहीं किया है।';

  @override
  String get checkIn => 'चेक इन';

  @override
  String get checkOut => 'चेक आउट';

  @override
  String checkedInAt(String time) {
    return '$time पर चेक इन किया';
  }

  @override
  String checkedInOfflineAt(String time) {
    return '$time पर चेक इन किया (ऑफ़लाइन, सिंक बाकी)';
  }

  @override
  String get doneForToday => 'आज का काम पूरा';

  @override
  String get doneForTodayOffline => 'आज का काम पूरा (ऑफ़लाइन, सिंक बाकी)';

  @override
  String get privacyNote =>
      'आपकी लोकेशन और मुहर लगी फ़ोटो मंज़ूरी देने वाले के लिए आपकी हाज़िरी के साथ सेव होती हैं। आप फ़ोटो अपनी साइट के WhatsApp ग्रुप में भी भेज सकते हैं।';

  @override
  String get addPhotoProof => 'फ़ोटो प्रमाण जोड़ें';

  @override
  String get photoProofHint =>
      'फ़ोटो पर समय और लोकेशन की मुहर लगती है और यह आपकी हाज़िरी के साथ भेजी जाती है।';

  @override
  String get photoOfSite => 'साइट की फ़ोटो';

  @override
  String get selfie => 'सेल्फ़ी';

  @override
  String get photoRequired => 'हाज़िरी लगाने के लिए फ़ोटो ज़रूरी है।';

  @override
  String get stepGps => 'सटीक GPS लोकेशन ली जा रही है...';

  @override
  String get stepCamera => 'कैमरा खुल रहा है...';

  @override
  String get stepCheckingIn => 'चेक इन हो रहा है...';

  @override
  String get stepCheckingOut => 'चेक आउट हो रहा है...';

  @override
  String get stepStamping => 'फ़ोटो पर मुहर लग रही है...';

  @override
  String get stepSubmitting => 'जमा हो रहा है...';

  @override
  String get locationNeeded => 'लोकेशन ज़रूरी है';

  @override
  String get savedOffline =>
      'इंटरनेट नहीं है। इस फ़ोन पर सेव हो गया; यह अपने आप सिंक हो जाएगा।';

  @override
  String pendingSync(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count एंट्री सिंक होनी बाकी हैं',
      one: '1 एंट्री सिंक होनी बाकी है',
    );
    return '$_temp0';
  }

  @override
  String get syncNow => 'अभी सिंक करें';

  @override
  String syncedCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count ऑफ़लाइन एंट्री सिंक हो गईं।',
      one: '1 ऑफ़लाइन एंट्री सिंक हो गई।',
    );
    return '$_temp0';
  }

  @override
  String syncRejected(String message) {
    return 'सर्वर ने स्वीकार नहीं किया: $message';
  }

  @override
  String pendingPhotos(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count फ़ोटो अपलोड होनी बाकी हैं',
      one: '1 फ़ोटो अपलोड होनी बाकी है',
    );
    return '$_temp0';
  }

  @override
  String get sharePromptAttendance =>
      'यह फ़ोटो मंज़ूरी के लिए आपकी हाज़िरी के साथ भेजी जाती है। आप इसे अपनी साइट के WhatsApp ग्रुप में भी भेज सकते हैं।';

  @override
  String get checkInPhoto => 'चेक इन फ़ोटो';

  @override
  String get checkOutPhoto => 'चेक आउट फ़ोटो';

  @override
  String distanceFromSite(int meters) {
    return 'कार्यस्थल से $meters मीटर';
  }

  @override
  String outsideSiteArea(int meters) {
    return 'कार्यस्थल के क्षेत्र से बाहर ($meters मीटर दूर)';
  }

  @override
  String get locGpsOff => 'हाज़िरी लगाने के लिए लोकेशन (GPS) चालू करें।';

  @override
  String get locBlocked =>
      'Ray Site के लिए लोकेशन की अनुमति बंद है। हाज़िरी लगाने के लिए ऐप सेटिंग्स में इसे चालू करें।';

  @override
  String get locPermissionNeeded =>
      'हाज़िरी लगाने के लिए लोकेशन की अनुमति ज़रूरी है।';

  @override
  String get locPreciseNeeded =>
      'Ray Site को आपकी सटीक लोकेशन चाहिए। सेटिंग्स में Ray Site के लिए \"सटीक लोकेशन\" चालू करें।';

  @override
  String get locNoFix =>
      'GPS लोकेशन नहीं मिल पाई। खुली जगह पर जाकर फिर से कोशिश करें।';

  @override
  String get locUnverified =>
      'लोकेशन कितनी सटीक है, यह पता नहीं चल पाया। खुली जगह पर जाकर फिर से कोशिश करें।';

  @override
  String locTooCoarse(int meters, int max) {
    return 'आपकी लोकेशन लगभग $meters मीटर तक ही सटीक है ($max मीटर या बेहतर चाहिए)। बाहर या खिड़की के पास जाकर फिर से कोशिश करें।';
  }

  @override
  String get checkedInTitle => 'चेक इन हो गया';

  @override
  String get checkedOutTitle => 'चेक आउट हो गया';

  @override
  String get reportSubmittedTitle => 'रिपोर्ट जमा हो गई';

  @override
  String get sharePrompt =>
      'यह फ़ोटो अपनी साइट के WhatsApp ग्रुप में भेजें। यह कहीं और अपलोड नहीं होती।';

  @override
  String get shareToWhatsApp => 'WhatsApp पर भेजें';

  @override
  String couldNotShare(String error) {
    return 'शेयर नहीं कर पाए: $error';
  }

  @override
  String get statusPresent => 'हाज़िर';

  @override
  String get statusLate => 'देर से';

  @override
  String get statusHalfDay => 'आधा दिन';

  @override
  String get statusAbsent => 'गैरहाज़िर';

  @override
  String get approvalPending => 'मंज़ूरी बाकी';

  @override
  String get approvalApproved => 'मंज़ूर';

  @override
  String get approvalRejected => 'नामंज़ूर';

  @override
  String get locationIn => 'इन';

  @override
  String get locationOut => 'आउट';

  @override
  String get mockLocation => 'डिवाइस ने नकली लोकेशन बताई';

  @override
  String get openInMaps => 'मैप में खोलें';

  @override
  String get noMapsApp =>
      'यह लोकेशन खोलने के लिए कोई मैप ऐप या ब्राउज़र नहीं मिला।';

  @override
  String couldNotOpenMaps(String error) {
    return 'मैप नहीं खुल पाया: $error';
  }

  @override
  String noteLabel(String note) {
    return 'नोट: $note';
  }

  @override
  String rejectedReason(String reason) {
    return 'नामंज़ूर: $reason';
  }

  @override
  String get recordedOffline => 'ऑफ़लाइन दर्ज';

  @override
  String overtimeShort(String duration) {
    return '+$duration ओवरटाइम';
  }

  @override
  String get previousMonth => 'पिछला महीना';

  @override
  String get nextMonth => 'अगला महीना';

  @override
  String get listView => 'सूची';

  @override
  String get calendarView => 'कैलेंडर';

  @override
  String noAttendanceIn(String month) {
    return '$month में कोई हाज़िरी दर्ज नहीं है।';
  }

  @override
  String noAttendanceOn(String day) {
    return '$day को कोई हाज़िरी नहीं।';
  }

  @override
  String get request => 'अनुरोध';

  @override
  String get requestSent => 'अनुरोध मंज़ूरी के लिए भेज दिया गया।';

  @override
  String get summaryPresent => 'हाज़िर दिन';

  @override
  String get summaryLate => 'देर से';

  @override
  String get summaryHalfDays => 'आधे दिन';

  @override
  String get summaryTotalHours => 'कुल घंटे';

  @override
  String get summaryOvertime => 'ओवरटाइम';

  @override
  String get summaryPending => 'बाकी';

  @override
  String get exportMonth => 'महीने की रिपोर्ट भेजें';

  @override
  String get exportPdf => 'PDF रिपोर्ट';

  @override
  String get exportCsv => 'CSV (Excel / Sheets)';

  @override
  String get exportNothing => 'इस महीने भेजने के लिए कुछ नहीं है।';

  @override
  String get legendLeave => 'छुट्टी';

  @override
  String get requestTitle => 'हाज़िरी का अनुरोध';

  @override
  String get requestIntro =>
      'उस दिन के लिए जब आप ऐप से चेक इन नहीं कर पाए। हर अनुरोध आपके मैनेजर देखते हैं।';

  @override
  String get date => 'तारीख';

  @override
  String get checkInTime => 'चेक इन का समय';

  @override
  String get checkOutTime => 'चेक आउट का समय';

  @override
  String get notIncluded => 'शामिल नहीं';

  @override
  String get changeCheckOutTime => 'चेक आउट का समय बदलें';

  @override
  String get status => 'स्थिति';

  @override
  String get reason => 'कारण';

  @override
  String get requestReasonHint => 'ऐप में हाज़िरी क्यों नहीं लगी';

  @override
  String get requestReasonTooShort => 'अपने मैनेजर के लिए छोटा सा कारण लिखें';

  @override
  String get checkOutAfterCheckIn => 'चेक आउट, चेक इन के बाद होना चाहिए।';

  @override
  String get sendForApproval => 'मंज़ूरी के लिए भेजें';

  @override
  String pendingCount(int count) {
    return '$count बाकी';
  }

  @override
  String get nothingToReview =>
      'देखने के लिए कुछ नहीं है। नए चेक इन और अनुरोध यहाँ दिखेंगे।';

  @override
  String get loadMore => 'और दिखाएँ';

  @override
  String get reject => 'नामंज़ूर करें';

  @override
  String get approve => 'मंज़ूर करें';

  @override
  String get rejectTitle => 'हाज़िरी नामंज़ूर करें';

  @override
  String get shownToEmployee => 'कर्मचारी को दिखेगा';

  @override
  String get attendanceApproved => 'हाज़िरी मंज़ूर हो गई।';

  @override
  String get attendanceRejected => 'हाज़िरी नामंज़ूर हो गई।';

  @override
  String get noLocationManual =>
      'लोकेशन नहीं: मैन्युअल अनुरोध के रूप में भेजा गया';

  @override
  String get employeeFallback => 'कर्मचारी';

  @override
  String get leaveTypeSick => 'बीमारी';

  @override
  String get leaveTypeVacation => 'अवकाश';

  @override
  String get leaveTypePersonal => 'निजी';

  @override
  String get leaveTypeMaternity => 'मातृत्व';

  @override
  String get leaveTypePaternity => 'पितृत्व';

  @override
  String get leaveTypeEmergency => 'आपातकालीन';

  @override
  String get myLeaves => 'मेरे छुट्टी अनुरोध';

  @override
  String get noLeaves => 'अभी तक कोई छुट्टी अनुरोध नहीं।';

  @override
  String get applyLeave => 'छुट्टी के लिए आवेदन करें';

  @override
  String get leaveStatusPending => 'बाकी';

  @override
  String get leaveStatusApproved => 'मंज़ूर';

  @override
  String get leaveStatusRejected => 'नामंज़ूर';

  @override
  String get leaveStatusCancelled => 'रद्द';

  @override
  String leaveDays(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count दिन',
      one: '1 दिन',
    );
    return '$_temp0';
  }

  @override
  String get leaveType => 'छुट्टी का प्रकार';

  @override
  String get leaveDates => 'तारीखें';

  @override
  String get leaveReasonHint => 'छुट्टी का कारण';

  @override
  String get leaveSubmitted => 'छुट्टी का अनुरोध भेज दिया गया।';

  @override
  String get teamCheckedIn => 'चेक इन';

  @override
  String get teamLate => 'देर से';

  @override
  String get teamNotYet => 'अभी नहीं';

  @override
  String teamOfTotal(int present, int total) {
    return '$total में से $present';
  }

  @override
  String get notCheckedInYet => 'अभी तक चेक इन नहीं किया';

  @override
  String get everyoneCheckedIn => 'सबने चेक इन कर लिया है।';

  @override
  String get nobodyCheckedIn => 'अभी तक किसी ने चेक इन नहीं किया है।';

  @override
  String get reportTitle => 'दैनिक साइट रिपोर्ट';

  @override
  String get project => 'प्रोजेक्ट';

  @override
  String get noProjects =>
      'आप अभी किसी प्रोजेक्ट में नहीं हैं। अपने मैनेजर से जोड़ने को कहें।';

  @override
  String get reportDate => 'रिपोर्ट की तारीख';

  @override
  String get activities => 'किया गया काम';

  @override
  String get addActivity => 'काम जोड़ें';

  @override
  String get activityDescription => 'क्या काम हुआ';

  @override
  String get category => 'श्रेणी';

  @override
  String get hours => 'घंटे';

  @override
  String get invalidHours => 'घंटे डालें, जैसे 2.5';

  @override
  String get catConstruction => 'निर्माण';

  @override
  String get catProcurement => 'खरीद';

  @override
  String get catDesign => 'डिज़ाइन';

  @override
  String get catInspection => 'निरीक्षण';

  @override
  String get catAdministrative => 'प्रशासनिक';

  @override
  String get catOther => 'अन्य';

  @override
  String get blockers => 'रुकावटें';

  @override
  String get addBlocker => 'रुकावट जोड़ें';

  @override
  String get blockerDescription => 'काम में क्या रुकावट है';

  @override
  String get severity => 'गंभीरता';

  @override
  String get sevLow => 'कम';

  @override
  String get sevMedium => 'मध्यम';

  @override
  String get sevHigh => 'ज़्यादा';

  @override
  String get sevCritical => 'गंभीर';

  @override
  String get nextSteps => 'अगले कदम (हर लाइन में एक)';

  @override
  String get notes => 'नोट्स';

  @override
  String get addSitePhoto => 'साइट की फ़ोटो जोड़ें';

  @override
  String get sitePhotoAdded => 'साइट की फ़ोटो जुड़ गई';

  @override
  String get submitReport => 'रिपोर्ट जमा करें';

  @override
  String get reportNeedsActivity => 'कम से कम एक काम जोड़ें।';

  @override
  String get reportSubmitted => 'रिपोर्ट जमा हो गई।';

  @override
  String get employeeCode => 'कर्मचारी ID';

  @override
  String get role => 'भूमिका';

  @override
  String get changePassword => 'पासवर्ड बदलें';

  @override
  String get currentPassword => 'मौजूदा पासवर्ड';

  @override
  String get newPassword => 'नया पासवर्ड';

  @override
  String get confirmPassword => 'नया पासवर्ड दोबारा डालें';

  @override
  String get passwordTooShort => 'कम से कम 6 अक्षर';

  @override
  String get passwordsDontMatch => 'पासवर्ड मेल नहीं खाते';

  @override
  String get passwordChanged => 'पासवर्ड बदल गया।';

  @override
  String get updatePassword => 'पासवर्ड अपडेट करें';

  @override
  String get reminders => 'रिमाइंडर';

  @override
  String get checkoutReminder => 'चेक आउट रिमाइंडर';

  @override
  String get checkoutReminderHint =>
      'अगर चेक इन के 9 घंटे बाद भी आप चेक इन हैं';

  @override
  String get checkinReminder => 'रोज़ का चेक इन रिमाइंडर';

  @override
  String checkinReminderHint(String time) {
    return '$time पर, अगर आपने पहले से चेक इन नहीं किया हो';
  }

  @override
  String get notificationsDenied =>
      'Ray Site के लिए नोटिफ़िकेशन बंद हैं। फ़ोन की सेटिंग्स में इन्हें चालू करें।';

  @override
  String get language => 'भाषा';

  @override
  String get languageSystem => 'फ़ोन की भाषा';

  @override
  String get reminderCheckoutTitle => 'अभी भी चेक इन हैं?';

  @override
  String get reminderCheckoutBody =>
      'आपने 9 घंटे पहले चेक इन किया था। साइट से निकलते समय Ray Site में चेक आउट करें।';

  @override
  String get reminderCheckinTitle => 'Ray Site में चेक इन करें';

  @override
  String get reminderCheckinBody => 'साइट पर पहुँचकर आज की हाज़िरी लगाएँ।';

  @override
  String get wordPending => 'बाकी';

  @override
  String get wordApproved => 'मंज़ूर';

  @override
  String get wordRejected => 'नामंज़ूर';

  @override
  String get wordFulfilled => 'पूरा हुआ';

  @override
  String get wordOpen => 'खुला';

  @override
  String get wordAcknowledged => 'देख लिया';

  @override
  String get wordResolved => 'हल हो गया';

  @override
  String get tierManagement => 'मैनेजमेंट';

  @override
  String get tierTeamLeader => 'टीम लीडर';

  @override
  String get tierTeamMember => 'टीम सदस्य';

  @override
  String get tierOffice => 'ऑफ़िस';

  @override
  String get tierNotSet => 'स्तर तय नहीं';

  @override
  String get tierLabel => 'स्तर';

  @override
  String get reportsToLabel => 'रिपोर्ट करते हैं';

  @override
  String reportsTo(String name) {
    return '$name को रिपोर्ट करते हैं';
  }

  @override
  String get sectionSite => 'साइट का काम';

  @override
  String get materialRequests => 'सामग्री अनुरोध';

  @override
  String get materialRequestsHint => 'अपनी साइट के लिए सामग्री या उपकरण माँगें';

  @override
  String get safetyReports => 'सुरक्षा रिपोर्ट';

  @override
  String get safetyReportsHint =>
      'खतरे, बाल-बाल बचे हादसे और चोट की रिपोर्ट करें';

  @override
  String get announcements => 'घोषणाएँ';

  @override
  String get announcementsHint => 'मैनेजमेंट की सूचनाएँ';

  @override
  String get announcementsHintManagement =>
      'सभी को या किसी एक टीम को सूचना भेजें';

  @override
  String get myLeave => 'मेरी छुट्टी';

  @override
  String get myLeaveHint => 'छुट्टी के लिए आवेदन करें और अपने अनुरोध देखें';

  @override
  String get poweredBy => 'Ray Infrastructures Pvt. Ltd. का Ray Site';

  @override
  String get notifications => 'सूचनाएँ';

  @override
  String get markAllRead => 'सब पढ़ा हुआ करें';

  @override
  String get noNotifications => 'कोई नई सूचना नहीं।';

  @override
  String audienceTeamOf(String name) {
    return 'टीम $name';
  }

  @override
  String get audienceEveryone => 'सभी';

  @override
  String get audienceOneTeam => 'एक टीम';

  @override
  String get newAnnouncement => 'नई घोषणा';

  @override
  String get noAnnouncements => 'अभी कोई घोषणा नहीं।';

  @override
  String get announcementSent => 'घोषणा भेज दी गई।';

  @override
  String get noTeamLeaders =>
      'अभी कोई टीम लीडर नहीं। HR हर कर्मचारी की प्रोफ़ाइल में स्तर तय करता है।';

  @override
  String get teamLeader => 'टीम लीडर';

  @override
  String peopleCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count लोग',
      one: '1 व्यक्ति',
    );
    return '$_temp0';
  }

  @override
  String get announcementTitle => 'शीर्षक';

  @override
  String get announcementBody => 'संदेश';

  @override
  String get sendAnnouncement => 'घोषणा भेजें';

  @override
  String get urgent => 'ज़रूरी';

  @override
  String get urgentHint => 'इसके बिना काम रुका है या रुक जाएगा';

  @override
  String neededByOn(String day) {
    return '$day तक चाहिए';
  }

  @override
  String decidedBy(String name) {
    return '$name ने तय किया';
  }

  @override
  String get newRequest => 'नया अनुरोध';

  @override
  String get noMaterialRequests => 'अभी कोई सामग्री अनुरोध नहीं।';

  @override
  String get rejectRequest => 'अनुरोध नामंज़ूर करें';

  @override
  String get markFulfilled => 'पूरा हुआ मार्क करें';

  @override
  String get requestSentToManagement => 'अनुरोध मैनेजमेंट को भेज दिया गया।';

  @override
  String get materialsNeeded => 'आपको क्या चाहिए?';

  @override
  String get itemName => 'सामान';

  @override
  String get itemNameHint => 'जैसे सीमेंट (OPC 53)';

  @override
  String get quantity => 'मात्रा';

  @override
  String get unit => 'इकाई';

  @override
  String get unitHint => 'बोरी, नग, मीटर';

  @override
  String get addItem => 'सामान जोड़ें';

  @override
  String get projectOptional => 'प्रोजेक्ट (वैकल्पिक)';

  @override
  String get neededBy => 'कब तक चाहिए';

  @override
  String get notSet => 'तय नहीं';

  @override
  String get sendRequest => 'अनुरोध भेजें';

  @override
  String get incHazard => 'खतरा';

  @override
  String get incNearMiss => 'बाल-बाल बचे';

  @override
  String get incInjury => 'चोट';

  @override
  String get incPropertyDamage => 'संपत्ति का नुकसान';

  @override
  String get whereLabel => 'कहाँ';

  @override
  String get whenLabel => 'कब';

  @override
  String acknowledgedBy(String name) {
    return '$name ने देख लिया';
  }

  @override
  String resolvedBy(String name) {
    return '$name ने हल किया';
  }

  @override
  String get reportIssue => 'सुरक्षा समस्या बताएँ';

  @override
  String get noSafetyReports => 'कोई सुरक्षा रिपोर्ट नहीं। सुरक्षित रहें!';

  @override
  String get resolveIssue => 'सुरक्षा समस्या हल करें';

  @override
  String get whatWasDone => 'क्या किया गया';

  @override
  String get resolve => 'हल करें';

  @override
  String get acknowledge => 'देख लिया';

  @override
  String get whatHappened => 'क्या हुआ?';

  @override
  String get describeIssue => 'समस्या बताएँ';

  @override
  String get describeIssueHint => 'क्या, ठीक कहाँ, और किसे खतरा है';

  @override
  String get addPhotoOptional => 'फ़ोटो जोड़ें (वैकल्पिक)';

  @override
  String get photoSharedNotUploaded =>
      'मुहर लगाकर आप WhatsApp पर भेजते हैं; अपलोड नहीं होती';

  @override
  String get sendSafetyReport => 'सुरक्षा रिपोर्ट भेजें';

  @override
  String get safetyReportSent => 'सुरक्षा रिपोर्ट भेज दी गई';

  @override
  String get tabAttendance => 'हाज़िरी';

  @override
  String get tabMaterials => 'सामग्री';

  @override
  String get tabSafety => 'सुरक्षा';

  @override
  String get rejectLeave => 'छुट्टी नामंज़ूर करें';

  @override
  String get leaveApproved => 'छुट्टी मंज़ूर हो गई।';

  @override
  String get leaveRejected => 'छुट्टी नामंज़ूर हो गई।';

  @override
  String get tabDashboard => 'डैशबोर्ड';

  @override
  String get tabTimesheet => 'टाइमशीट';

  @override
  String get tabSiteReports => 'साइट रिपोर्ट';

  @override
  String get tabMore => 'और';

  @override
  String get todayHeading => 'आज';

  @override
  String presentOfTotal(int total) {
    return '$total में से हाज़िर';
  }

  @override
  String get thisMonth => 'इस महीने';

  @override
  String get lateDays => 'देर वाले दिन';

  @override
  String get waitingOnYou => 'आपके पास बाकी';

  @override
  String get openApprovals => 'मंज़ूरी खोलें';

  @override
  String get openSafetyIssues => 'खुली सुरक्षा समस्याएँ';

  @override
  String get presenceTrend => 'हर दिन हाज़िर लोग';

  @override
  String peakDay(int count, String day) {
    return 'सबसे ज़्यादा: $day को $count';
  }

  @override
  String get noSiteReports => 'आपकी टीम से अभी कोई साइट रिपोर्ट नहीं।';

  @override
  String get nextStepsLabel => 'आगे';

  @override
  String get exportTeamMonth => 'टीम रिपोर्ट भेजें';

  @override
  String get noTeamMembers => 'अभी कोई आपको रिपोर्ट नहीं करता।';

  @override
  String get person => 'व्यक्ति';

  @override
  String daysShort(int count) {
    return '$count दिन';
  }

  @override
  String get quickActions => 'तुरंत काम';

  @override
  String get actionSiteReport => 'साइट रिपोर्ट';

  @override
  String get actionMaterials => 'सामग्री';

  @override
  String get actionSafety => 'सुरक्षा समस्या';

  @override
  String get actionLeave => 'छुट्टी';

  @override
  String get latestAnnouncement => 'नई घोषणा';

  @override
  String get seeAll => 'सब देखें';

  @override
  String get legendToday => 'आज';

  @override
  String get backToToday => 'इस महीने पर लौटें';

  @override
  String get onLeaveThatDay => 'इस दिन मंज़ूर छुट्टी पर।';

  @override
  String get monthSummary => 'महीने का सारांश';

  @override
  String get mobileNumber => 'मोबाइल नंबर';

  @override
  String get enterMobile => 'अपना 10 अंकों का मोबाइल नंबर दर्ज करें';

  @override
  String get sendCode => 'कोड भेजें';

  @override
  String get smsCode => 'SMS कोड';

  @override
  String get emailCode => 'ईमेल कोड';

  @override
  String get enterOtp => '6 अंकों का कोड दर्ज करें';

  @override
  String get verifyAndSignIn => 'सत्यापित करें और साइन इन करें';

  @override
  String get resendCode => 'कोड दोबारा भेजें';

  @override
  String resendIn(int seconds) {
    return '$seconds सेकंड में दोबारा भेजें';
  }

  @override
  String get emailCodeInstead => 'इसके बजाय ईमेल पर कोड भेजें';

  @override
  String smsCodeSentTo(String phone) {
    return '$phone पर SMS से कोड भेजा गया';
  }

  @override
  String get emailCodeSent =>
      'अगर यह नंबर पंजीकृत है, तो इसके ईमेल पर लॉगिन कोड भेज दिया गया है।';

  @override
  String get usePasswordLogin => 'ईमेल और पासवर्ड से साइन इन करें';

  @override
  String get usePhoneLogin => 'मोबाइल नंबर से साइन इन करें';

  @override
  String get smsWrongCode => 'गलत कोड। SMS देखकर फिर से कोशिश करें।';

  @override
  String get smsExpired => 'कोड की समय-सीमा खत्म हो गई। नया कोड भेजें।';

  @override
  String get smsTooMany =>
      'बहुत ज़्यादा प्रयास। बाद में कोशिश करें या ईमेल कोड का उपयोग करें।';

  @override
  String get smsFailed =>
      'फ़ोन नंबर सत्यापित नहीं हो सका। फिर से कोशिश करें या ईमेल कोड का उपयोग करें।';
}
