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
  String get checkOutOptional => 'चेक आउट (वैकल्पिक)';

  @override
  String get checkOutOptionalHint =>
      'आपकी हाज़िरी लग गई है। घंटे दर्ज करवाने हों तो ही चेक आउट करें।';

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
  String get sharePrompt => 'यह फ़ोटो अपनी साइट के WhatsApp ग्रुप में भेजें।';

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
  String get passwordTooShort => 'कम से कम 8 अक्षर';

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
    return 'काम के दिनों में $time पर, अगर आपने पहले से चेक इन नहीं किया हो';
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
      'कब और कहाँ ली गई, इसकी मुहर लगकर रिपोर्ट के साथ अपलोड होती है';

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

  @override
  String get tsTabHours => 'घंटे';

  @override
  String get tsTabApprovals => 'टाइमशीट';

  @override
  String get tsTabTeam => 'काम के घंटे';

  @override
  String get tsPreviousWeek => 'पिछला सप्ताह';

  @override
  String get tsNextWeek => 'अगला सप्ताह';

  @override
  String get tsThisWeek => 'इस सप्ताह';

  @override
  String get tsStatusDraft => 'ड्राफ़्ट';

  @override
  String get tsStatusSubmitted => 'जमा किया गया';

  @override
  String get tsWeekTotal => 'सप्ताह का कुल';

  @override
  String tsAttended(String hours) {
    return 'हाज़िरी $hours';
  }

  @override
  String get tsNoAttendance => 'हाज़िरी के घंटे नहीं';

  @override
  String tsOverAttended(String attended) {
    return 'हाज़िरी के $attended से ज़्यादा घंटे दर्ज हैं। इस दिन के घंटे जाँचें।';
  }

  @override
  String get tsLoggedWithoutAttendance =>
      'बिना हाज़िरी घंटों वाले दिन घंटे दर्ज हैं (चेक इन या चेक आउट नहीं)। इस दिन के घंटे जाँचें।';

  @override
  String get tsNoHours => 'कोई घंटे दर्ज नहीं';

  @override
  String get tsTapDayToLog =>
      'अपने घंटे दर्ज करने के लिए किसी दिन पर टैप करें।';

  @override
  String get tsSubmitWeek => 'सप्ताह जमा करें';

  @override
  String get tsSubmitTitle => 'यह सप्ताह जमा करें?';

  @override
  String tsSubmitBody(String hours, String week) {
    return '$week के $hours मंज़ूरी के लिए आपके टीम लीडर के पास जाएँगे। समीक्षा से पहले सप्ताह वापस लिए बिना आप इन्हें बदल नहीं सकेंगे।';
  }

  @override
  String get tsSubmit => 'जमा करें';

  @override
  String get tsSubmitted => 'सप्ताह आपके टीम लीडर को भेज दिया गया।';

  @override
  String get tsRecallWeek => 'सप्ताह वापस लें';

  @override
  String get tsRecalled => 'सप्ताह वापस ले लिया गया। अब आप इसे बदल सकते हैं।';

  @override
  String get tsLockedSubmitted =>
      'आपके टीम लीडर की मंज़ूरी बाकी है। बदलने के लिए सप्ताह वापस लें।';

  @override
  String get tsLockedApproved =>
      'मंज़ूर हो गया। यह सप्ताह अब बदला नहीं जा सकता।';

  @override
  String get tsLocked => 'यह सप्ताह बदला नहीं जा सकता।';

  @override
  String tsSubmittedAt(String time) {
    return '$time को जमा किया';
  }

  @override
  String get tsAddProject => 'प्रोजेक्ट जोड़ें';

  @override
  String get tsNoEntries =>
      'इस दिन कोई घंटे दर्ज नहीं हैं। शुरू करने के लिए प्रोजेक्ट जोड़ें।';

  @override
  String get tsTask => 'कार्य (वैकल्पिक)';

  @override
  String get tsNoTask => 'कोई खास कार्य नहीं';

  @override
  String get tsChooseTask => 'कार्य चुनें';

  @override
  String get tsDescription => 'आपने क्या काम किया? (वैकल्पिक)';

  @override
  String get tsLessHours => 'आधा घंटा कम';

  @override
  String get tsMoreHours => 'आधा घंटा ज़्यादा';

  @override
  String get tsDayTotal => 'दिन का कुल';

  @override
  String get tsDayOver24 => 'एक दिन में 24 घंटे से ज़्यादा नहीं हो सकते।';

  @override
  String get tsSaveHours => 'घंटे सेव करें';

  @override
  String get tsSaved => 'घंटे सेव हो गए।';

  @override
  String get tsDiscardTitle => 'बदलाव छोड़ दें?';

  @override
  String get tsDiscardBody => 'इस दिन के आपके बदलाव सेव नहीं हुए हैं।';

  @override
  String get tsDiscard => 'छोड़ दें';

  @override
  String get tsKeepEditing => 'बदलाव जारी रखें';

  @override
  String get tsConnectToSave =>
      'इंटरनेट कनेक्शन नहीं है। सेव करने के लिए इंटरनेट से जुड़ें।';

  @override
  String get tsErrWeekLocked =>
      'यह सप्ताह जमा या मंज़ूर हो चुका है, इसलिए इसे बदला नहीं जा सकता।';

  @override
  String get tsErrProjectNotAllowed =>
      'आप इस प्रोजेक्ट पर घंटे दर्ज नहीं कर सकते। अपने मैनेजर से आपको इसमें जोड़ने को कहें।';

  @override
  String get tsErrNoEmployee =>
      'आपका खाता किसी कर्मचारी रिकॉर्ड से जुड़ा नहीं है। HR से इसे जोड़ने को कहें।';

  @override
  String get tsChooseProject => 'प्रोजेक्ट चुनें';

  @override
  String get tsSearchProjects => 'प्रोजेक्ट खोजें';

  @override
  String get tsSearchHint => 'खोजने के लिए 2 या ज़्यादा अक्षर लिखें';

  @override
  String get tsNoProjectsHint =>
      'आप अभी किसी प्रोजेक्ट टीम में नहीं हैं। अपने प्रोजेक्ट मैनेजर से आपको प्रोजेक्ट टीम में जोड़ने को कहें।';

  @override
  String get tsErrWeekNotSubmitted =>
      'यह सप्ताह अब मंज़ूरी के लिए बाकी नहीं है। रीफ़्रेश करने के लिए नीचे खींचें।';

  @override
  String tsNoProjectsFound(String query) {
    return '$query के लिए कोई प्रोजेक्ट नहीं मिला।';
  }

  @override
  String get tsNothingSubmitted =>
      'कोई टाइमशीट बाकी नहीं। जमा किए गए सप्ताह यहाँ दिखेंगे।';

  @override
  String get tsNoTeamWeeks => 'इस सप्ताह की अभी कोई टाइमशीट नहीं है।';

  @override
  String get tsRejectTitle => 'टाइमशीट नामंज़ूर करें';

  @override
  String get tsReasonTooShort => 'कम से कम 3 अक्षरों का कारण लिखें';

  @override
  String get tsApproved => 'टाइमशीट मंज़ूर की गई।';

  @override
  String get tsRejected => 'टाइमशीट नामंज़ूर की गई।';

  @override
  String get tsHoursWorked => 'काम के घंटे';

  @override
  String get tsAbsentHint =>
      'गैरहाज़िर में बीते दिन गिने जाते हैं (रविवार छोड़कर) जिनमें न हाज़िरी है, न मंज़ूर छुट्टी।';

  @override
  String get errSessionExpired =>
      'आपका सेशन समाप्त हो गया है। कृपया फिर से साइन इन करें।';

  @override
  String get errNotAllowed => 'आपको यह करने की अनुमति नहीं है।';

  @override
  String get errTooManyRequests =>
      'बहुत अधिक प्रयास हुए। कृपया एक मिनट रुककर फिर कोशिश करें।';

  @override
  String get errServer =>
      'सर्वर में समस्या आई। कृपया कुछ मिनट बाद फिर कोशिश करें।';

  @override
  String get errUnexpectedReply =>
      'ऐप सर्वर का जवाब नहीं पढ़ सका। कृपया फिर कोशिश करें या ऐप अपडेट करें।';

  @override
  String syncRequestedCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other:
          '$count दिनों की हाज़िरी 24 घंटे बाद सर्वर पर पहुँची, इसलिए उन्हें हाज़िरी अनुरोध के रूप में भेजा गया।',
      one: '1 दिन की हाज़िरी 24 घंटे बाद सर्वर पर पहुँची, इसलिए उसे हाज़िरी अनुरोध के रूप में भेजा गया।',
    );
    return '$_temp0';
  }

  @override
  String syncNeedsActionCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count चेक इन स्वीकार नहीं हुए। आज वाली स्क्रीन देखें।',
      one: '1 चेक इन स्वीकार नहीं हुआ। आज वाली स्क्रीन देखें।',
    );
    return '$_temp0';
  }

  @override
  String get refusedTitle => 'सर्वर ने स्वीकार नहीं किया';

  @override
  String get refusedHint =>
      'इन्हें अपने अप्रूवर के लिए हाज़िरी अनुरोध के रूप में भेजें, या हटा दें।';

  @override
  String refusedCheckIn(String when) {
    return 'चेक इन · $when';
  }

  @override
  String refusedCheckOut(String when) {
    return 'चेक आउट · $when';
  }

  @override
  String get refusedRequestNote =>
      'Ray Site ऐप में हाज़िरी लगाई थी; सर्वर ने उसे स्वीकार नहीं किया।';

  @override
  String get sendAsRequest => 'अनुरोध के रूप में भेजें';

  @override
  String get markDiscard => 'हटाएँ';

  @override
  String get discardMarksTitle => 'ये एंट्री हटाएँ?';

  @override
  String get discardMarksBody => 'ये इस फ़ोन से हट जाएँगी और भेजी नहीं जाएँगी।';

  @override
  String get recoverFinishing => 'अधूरा रह गया चेक इन पूरा किया जा रहा है…';

  @override
  String get recoverTitle => 'अधूरी हाज़िरी';

  @override
  String recoverCheckInBody(String time) {
    return '$time पर आपका चेक इन फ़ोटो सेव होने से पहले रुक गया। इसे पूरा करने के लिए अभी फ़ोटो लें।';
  }

  @override
  String recoverCheckOutBody(String time) {
    return '$time पर आपका चेक आउट फ़ोटो सेव होने से पहले रुक गया। इसे पूरा करने के लिए अभी फ़ोटो लें।';
  }

  @override
  String get recoverDiscarded =>
      'पहले का अधूरा चेक इन हटा दिया गया। कृपया फिर से हाज़िरी लगाएँ।';

  @override
  String get markTakePhoto => 'फ़ोटो लें';

  @override
  String todayFromPhone(String time) {
    return 'इस फ़ोन में सेव जानकारी ($time)। सर्वर से जुड़ने पर अपडेट होगी।';
  }

  @override
  String checkedInYesterdayAt(String time) {
    return 'कल $time पर चेक इन किया';
  }

  @override
  String get officeNoProject => 'ऑफ़िस (कोई प्रोजेक्ट नहीं)';

  @override
  String projectNamed(String name) {
    return 'प्रोजेक्ट: $name';
  }

  @override
  String get chooseProject => 'यह चेक इन किस प्रोजेक्ट में जोड़ें';

  @override
  String get projectsUnavailable =>
      'प्रोजेक्ट लोड नहीं हो सके। अपना कनेक्शन जाँचकर फिर कोशिश करें।';

  @override
  String get locSendRequestInstead => 'इसके बजाय अनुरोध भेजें';

  @override
  String get locRequestNote =>
      'जहाँ मैं काम कर रहा हूँ वहाँ GPS सटीक लोकेशन नहीं ले सका, इसलिए मैं यह अनुरोध भेज रहा हूँ।';

  @override
  String sitePhotoLimit(int count) {
    return 'आप $count तक और फ़ोटो जोड़ सकते हैं।';
  }

  @override
  String get sitePhotos => 'साइट फ़ोटो';

  @override
  String extraPhotosAdded(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count और फ़ोटो जोड़ी गईं; ये आपकी हाज़िरी के साथ अपलोड होंगी।',
      one: '1 और फ़ोटो जोड़ी गई; यह आपकी हाज़िरी के साथ अपलोड होगी।',
    );
    return '$_temp0';
  }

  @override
  String get addMorePhotos => 'और फ़ोटो जोड़ें';

  @override
  String photosSwipe(int count) {
    return '$count फ़ोटो - हर एक देखने के लिए स्वाइप करें';
  }

  @override
  String get editReportTitle => 'दैनिक रिपोर्ट बदलें';

  @override
  String get myReports => 'मेरी रिपोर्टें';

  @override
  String get myReportsEmpty => 'आपने अभी तक कोई दैनिक रिपोर्ट नहीं भेजी है।';

  @override
  String get reportExistsForDay =>
      'इस प्रोजेक्ट के लिए इस दिन की रिपोर्ट आप पहले ही भेज चुके हैं।';

  @override
  String get reportExistsAcknowledged =>
      'इस दिन की आपकी रिपोर्ट देख ली गई है, अब इसे बदला नहीं जा सकता।';

  @override
  String get editIt => 'इसे बदलें';

  @override
  String get viewIt => 'देखें';

  @override
  String get openExistingReportTitle => 'रिपोर्ट पहले ही भेजी जा चुकी है';

  @override
  String get openExistingReportBody =>
      'इस प्रोजेक्ट के लिए इस दिन की रिपोर्ट पहले से है। उसे बदलने के लिए खोलें? यहाँ लिखा हुआ उस रिपोर्ट से बदल जाएगा; आपकी नई फ़ोटो बनी रहेंगी।';

  @override
  String get openReport => 'रिपोर्ट खोलें';

  @override
  String get editingReport => 'आप अपनी भेजी हुई रिपोर्ट बदल रहे हैं।';

  @override
  String get saveChanges => 'बदलाव सहेजें';

  @override
  String get reportUpdated => 'रिपोर्ट अपडेट हो गई।';

  @override
  String get sectionWeather => 'मौसम';

  @override
  String get weatherClear => 'साफ़';

  @override
  String get weatherCloudy => 'बादल';

  @override
  String get weatherRain => 'बारिश';

  @override
  String get weatherHeavyRain => 'तेज़ बारिश';

  @override
  String get weatherRemarks => 'मौसम पर टिप्पणी';

  @override
  String get sectionManpower => 'मज़दूर और कर्मचारी';

  @override
  String get addTrade => 'काम का प्रकार जोड़ें';

  @override
  String get trade => 'काम का प्रकार';

  @override
  String get tradeMason => 'राजमिस्त्री';

  @override
  String get tradeCarpenter => 'बढ़ई';

  @override
  String get tradeBarBender => 'सरिया बांधने वाला';

  @override
  String get tradeHelper => 'हेल्पर';

  @override
  String get tradeOperator => 'ऑपरेटर';

  @override
  String get tradeSupervisor => 'सुपरवाइज़र';

  @override
  String get tradeEngineer => 'इंजीनियर';

  @override
  String get ownCount => 'अपने कर्मचारी';

  @override
  String get subcontractorCount => 'ठेकेदार के';

  @override
  String workersCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count मज़दूर',
      one: '1 मज़दूर',
    );
    return '$_temp0';
  }

  @override
  String get invalidCount => 'पूरी संख्या लिखें';

  @override
  String get sectionEquipment => 'मशीनें और उपकरण';

  @override
  String get addEquipment => 'मशीन जोड़ें';

  @override
  String get equipmentName => 'मशीन या उपकरण';

  @override
  String get workingHours => 'चालू घंटे';

  @override
  String get idleHours => 'खाली घंटे';

  @override
  String get equipmentHoursTooMany =>
      'चालू और खाली घंटे मिलाकर 24 से ज़्यादा हैं।';

  @override
  String get sectionMaterialsReceived => 'आया हुआ सामान';

  @override
  String get sectionMaterialsConsumed => 'इस्तेमाल हुआ सामान';

  @override
  String get addMaterial => 'सामान जोड़ें';

  @override
  String get sectionHindrances => 'काम में अड़चनें';

  @override
  String get addHindrance => 'अड़चन जोड़ें';

  @override
  String get hindranceDescription => 'काम किस वजह से रुका';

  @override
  String get fromTime => 'से';

  @override
  String get toTime => 'तक';

  @override
  String get cause => 'कारण';

  @override
  String get causeClient => 'क्लाइंट';

  @override
  String get causeWeather => 'मौसम';

  @override
  String get causeMaterial => 'सामान';

  @override
  String get causeLabour => 'मज़दूर';

  @override
  String get causeEquipment => 'मशीन';

  @override
  String get causeDesign => 'डिज़ाइन / ड्रॉइंग';

  @override
  String hindranceTimesInvalid(int number) {
    return 'अड़चन $number: दोनों समय चुनें; \"तक\" का समय \"से\" के बाद होना चाहिए।';
  }

  @override
  String get sectionSafety => 'सुरक्षा से जुड़ी बातें';

  @override
  String get safetyObservationsHint =>
      'देखे गए असुरक्षित काम या हालात, टूलबॉक्स टॉक';

  @override
  String get sectionTemplate => 'प्रोजेक्ट रिपोर्ट फ़ॉर्म';

  @override
  String get templateLoadFailed =>
      'इस प्रोजेक्ट का रिपोर्ट फ़ॉर्म लोड नहीं हो सका।';

  @override
  String templateNeedsCategories(String categories) {
    return 'इस प्रोजेक्ट में इन श्रेणियों में काम लिखना ज़रूरी है: $categories';
  }

  @override
  String get templateNeedsBlockers =>
      'इस प्रोजेक्ट में कम से कम एक रुकावट लिखना ज़रूरी है।';

  @override
  String get templateNeedsNextSteps =>
      'इस प्रोजेक्ट में कम से कम एक अगला कदम लिखना ज़रूरी है।';

  @override
  String get templateNeedsFinancials =>
      'इस प्रोजेक्ट में भुगतान या बिल लिखना ज़रूरी है।';

  @override
  String templateNeedsPhoto(String field) {
    return '$field: नीचे साइट फ़ोटो जोड़ें।';
  }

  @override
  String get sectionFinancials => 'भुगतान और बिल';

  @override
  String get paymentsProcessed => 'किए गए भुगतान';

  @override
  String get invoicesReceived => 'मिले हुए बिल';

  @override
  String get vendor => 'विक्रेता';

  @override
  String get paymentReference => 'भुगतान संदर्भ';

  @override
  String get invalidNumber => 'संख्या लिखें';

  @override
  String get photoFieldHint => 'इसे नीचे साइट फ़ोटो में जोड़ें।';

  @override
  String get pickDate => 'तारीख चुनें';

  @override
  String get pickBoqItem => 'BOQ आइटम से जोड़ें';

  @override
  String get searchBoq => 'BOQ आइटम खोजें';

  @override
  String get unlinkBoq => 'BOQ से नहीं जुड़ा';

  @override
  String get quantityDone => 'किए गए काम की मात्रा';

  @override
  String get quantityDoneHint => 'जैसे 20 घन मीटर PCC';

  @override
  String get sectionNotes => 'अगले कदम और नोट्स';

  @override
  String photosAlreadyAttached(int count) {
    return '$count रिपोर्ट में पहले से';
  }

  @override
  String photosLimit(int max) {
    return 'ज़्यादा से ज़्यादा $max फ़ोटो';
  }

  @override
  String get photoNoLocation => 'लोकेशन नहीं मिली';

  @override
  String get photoSavedWithoutLocation =>
      'GPS नहीं मिला: फ़ोटो रखी गई है और उस पर \"location unavailable\" लिखा जाएगा।';

  @override
  String get photosRetryHint => 'नेटवर्क मिलते ही ये अपने आप अपलोड होंगी।';

  @override
  String get photoNotUploaded => 'फ़ोटो अपलोड नहीं हुई';

  @override
  String get dismiss => 'छोड़ दें';

  @override
  String get reportSavedPhotosUploading =>
      'रिपोर्ट सहेज ली गई। फ़ोटो अपलोड हो रही हैं।';

  @override
  String get safetyReportSentPhotosUploading =>
      'सुरक्षा रिपोर्ट भेज दी गई। फ़ोटो अपलोड हो रही हैं।';

  @override
  String get photosUploadFailed =>
      'कुछ फ़ोटो अभी अपलोड नहीं हो सकीं। रिपोर्ट सूची से फिर कोशिश करें।';

  @override
  String get sharePromptReport =>
      'आपकी फ़ोटो RayERP में रिपोर्ट के साथ सहेजी गई हैं। आप इन्हें अपनी साइट के WhatsApp ग्रुप में भी भेज सकते हैं।';

  @override
  String get unsentFormTitle => 'यह फ़ॉर्म रखें?';

  @override
  String get unsentFormBody =>
      'यह अभी भेजा नहीं गया है। बाद में पूरा करने के लिए ड्राफ़्ट रखें, या हटा दें।';

  @override
  String get keepDraft => 'ड्राफ़्ट रखें';

  @override
  String get discardDraft => 'हटा दें';

  @override
  String get draftRestored => 'आपका न भेजा गया ड्राफ़्ट वापस लाया गया।';

  @override
  String get reportDetailTitle => 'दैनिक रिपोर्ट';

  @override
  String get editReport => 'रिपोर्ट बदलें';

  @override
  String get wordSubmitted => 'भेजी गई';

  @override
  String get wordDraft => 'ड्राफ़्ट';

  @override
  String get wordInvestigating => 'जाँच चल रही है';

  @override
  String get wordClosed => 'बंद';

  @override
  String get wordReceived => 'मिल गया';

  @override
  String photoTakenAt(String time) {
    return '$time पर ली गई';
  }

  @override
  String incidentPhotoCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count फ़ोटो',
      one: '1 फ़ोटो',
    );
    return '$_temp0';
  }

  @override
  String get cancelRequest => 'अनुरोध रद्द करें';

  @override
  String get cancelRequestConfirm =>
      'यह अनुरोध वापस लें? प्रबंधन को यह अब नहीं दिखेगा।';

  @override
  String get keepIt => 'नहीं, रहने दें';

  @override
  String get requestCancelled => 'अनुरोध रद्द किया गया।';

  @override
  String get markReceived => 'मिल गया दर्ज करें';

  @override
  String get receivedNoteLabel => 'नोट (वैकल्पिक): क्या आया, कुछ कम तो नहीं';

  @override
  String get materialsMarkedReceived => 'मिल गया दर्ज किया गया।';

  @override
  String receivedNoteLine(String note) {
    return 'मिलने पर: $note';
  }

  @override
  String get fixHighlighted => 'लाल रंग में दिखाए गए फ़ील्ड ठीक करें।';

  @override
  String get leaveBalanceTitle => 'छुट्टी का बैलेंस';

  @override
  String leaveBalanceLeft(String left, String total) {
    return '$total में से $left बाकी';
  }

  @override
  String leaveBalanceDetail(String used, String pending) {
    return 'ली गई $used  |  मंज़ूरी बाकी $pending';
  }

  @override
  String leaveDaysFraction(String count) {
    return '$count दिन';
  }

  @override
  String get halfDay => 'आधा दिन';

  @override
  String get halfDayFirst => 'पहला हाफ़';

  @override
  String get halfDaySecond => 'दूसरा हाफ़';

  @override
  String get halfDayFirstLabel => 'आधा दिन (पहला हाफ़)';

  @override
  String get halfDaySecondLabel => 'आधा दिन (दूसरा हाफ़)';

  @override
  String get leaveCounting => 'छुट्टी के दिन गिने जा रहे हैं...';

  @override
  String leaveCharged(String days) {
    return 'छुट्टी के दिन: $days';
  }

  @override
  String leaveWeeklyOffsFree(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count साप्ताहिक अवकाश नहीं गिने गए',
      one: '1 साप्ताहिक अवकाश नहीं गिना गया',
    );
    return '$_temp0';
  }

  @override
  String leaveHolidaysFree(String names) {
    return 'ये अवकाश नहीं गिने गए: $names';
  }

  @override
  String get leaveAllDaysCount =>
      'साप्ताहिक अवकाश और अवकाश भी छुट्टी के दिनों में गिने जाते हैं।';

  @override
  String get leaveOnlyDaysOff =>
      'ये सभी तारीखें साप्ताहिक अवकाश या अवकाश की हैं। काम के दिन चुनें।';

  @override
  String leaveOverBalance(String left) {
    return 'यह इस छुट्टी के बचे $left दिनों से ज़्यादा है। फ़ैसला आपके मैनेजर करेंगे।';
  }

  @override
  String get leaveCountFailed =>
      'अभी दिन नहीं गिने जा सके। भेजने पर गिने जाएँगे।';

  @override
  String get cancelLeave => 'छुट्टी रद्द करें';

  @override
  String get cancelLeaveTitle => 'यह छुट्टी रद्द करें?';

  @override
  String get cancelLeaveBody =>
      'आपके मैनेजर को बताया जाएगा। आप बाद में फिर आवेदन कर सकते हैं।';

  @override
  String get keepLeave => 'छुट्टी रखें';

  @override
  String get leaveCancelled => 'छुट्टी रद्द कर दी गई।';

  @override
  String get reasonOptional => 'कारण (वैकल्पिक)';

  @override
  String get selectForBulk => 'चुनें';

  @override
  String get selectAll => 'सब चुनें';

  @override
  String get clearSelection => 'चयन हटाएँ';

  @override
  String selectedCount(int count) {
    return '$count चुने गए';
  }

  @override
  String approveSelected(int count) {
    return 'मंज़ूर करें ($count)';
  }

  @override
  String rejectSelected(int count) {
    return 'नामंज़ूर करें ($count)';
  }

  @override
  String rejectSelectedTitle(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count अनुरोध नामंज़ूर करें',
      one: '1 अनुरोध नामंज़ूर करें',
    );
    return '$_temp0';
  }

  @override
  String bulkDecided(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count अनुरोधों पर फ़ैसला हो गया।',
      one: '1 अनुरोध पर फ़ैसला हो गया।',
    );
    return '$_temp0';
  }

  @override
  String bulkPartlyDecided(int done, int failed, String reason) {
    return '$done पर फ़ैसला हुआ, $failed पर नहीं। $reason';
  }

  @override
  String get noAttendanceToReview =>
      'कोई चेक इन बाकी नहीं। नए चेक इन और हाज़िरी अनुरोध यहाँ दिखेंगे।';

  @override
  String get noLeaveToReview => 'कोई छुट्टी अनुरोध बाकी नहीं।';

  @override
  String get noMaterialsToReview => 'कोई सामग्री अनुरोध बाकी नहीं।';

  @override
  String get noIncidentsToReview => 'कोई खुली सुरक्षा रिपोर्ट नहीं।';

  @override
  String get teamOnLeave => 'छुट्टी पर';

  @override
  String get teamOff => 'आज अवकाश';

  @override
  String get teamWeeklyOff => 'साप्ताहिक अवकाश';

  @override
  String teamHoliday(String name) {
    return 'अवकाश: $name';
  }

  @override
  String get markAttendance => 'हाज़िरी लगाएँ';

  @override
  String get correctAttendance => 'सुधारें';

  @override
  String markAttendanceFor(String name) {
    return '$name की हाज़िरी लगाएँ';
  }

  @override
  String correctAttendanceFor(String name) {
    return '$name की हाज़िरी सुधारें';
  }

  @override
  String get teamMarkIntro =>
      'उनके लिए जो अपने फ़ोन से हाज़िरी नहीं लगा सकते। इसे कोई दूसरा मैनेजर मंज़ूर करेगा।';

  @override
  String get teamMarkReasonHint => 'आप क्यों लगा रहे हैं, जैसे फ़ोन खराब है';

  @override
  String get teamCorrectReasonHint => 'क्या गलत था, जैसे चेक आउट भूल गए';

  @override
  String get teamMarkSent =>
      'सेव हो गया। यह मंज़ूरी के लिए दूसरे मैनेजर के पास जाएगा।';

  @override
  String get legendHoliday => 'अवकाश';

  @override
  String get legendWeeklyOff => 'साप्ताहिक अवकाश';

  @override
  String get channelReminders => 'हाज़िरी रिमाइंडर';

  @override
  String get channelRemindersDescription => 'चेक इन और चेक आउट के रिमाइंडर';

  @override
  String get channelAlerts => 'मंज़ूरी और अपडेट';

  @override
  String get channelAlertsDescription =>
      'नई मंज़ूरियाँ, छुट्टी के फ़ैसले और सूचनाएँ';

  @override
  String get removeAnnouncementTitle => 'यह सूचना हटाएँ?';

  @override
  String get removeAnnouncementBody =>
      'यह उन सभी के लिए हट जाएगी जिन्हें भेजी गई थी।';

  @override
  String get announcementRemoved => 'सूचना हटा दी गई।';

  @override
  String get audienceMyTeam => 'मेरी टीम';

  @override
  String get announcementsHintTeamLeader => 'सूचनाएँ, और अपनी टीम को घोषणा';

  @override
  String get roleRoot => 'रूट (पूरी पहुँच)';

  @override
  String get roleAdmin => 'एडमिन';

  @override
  String get roleManager => 'मैनेजर';

  @override
  String get roleEmployee => 'कर्मचारी';

  @override
  String get rolePending => 'मंज़ूरी का इंतज़ार';

  @override
  String get currentPasswordWrong => 'मौजूदा पासवर्ड गलत है।';

  @override
  String get noEmployeeTitle => 'खाता किसी कर्मचारी से जुड़ा नहीं है';

  @override
  String get noEmployeeBody =>
      'हाज़िरी, छुट्टी और टीम के टैब के लिए कर्मचारी रिकॉर्ड चाहिए। अपना खाता जोड़ने के लिए HR से कहें।';

  @override
  String get joinButton => 'पहली बार? Ray Site से जुड़ें';

  @override
  String get joinTitle => 'Ray Site से जुड़ें';

  @override
  String get joinLoginIntro =>
      'HR ने जो जॉइनिंग ईमेल और पासवर्ड दिया है, वह डालें।';

  @override
  String get joinEmail => 'जॉइनिंग ईमेल';

  @override
  String get joinPassword => 'जॉइनिंग पासवर्ड';

  @override
  String get joinContinue => 'आगे बढ़ें';

  @override
  String get joinWhoTitle => 'आप कौन हैं?';

  @override
  String get joinWhoIntro => 'अपना नाम वैसे ही खोजें जैसे HR ने दर्ज किया है।';

  @override
  String get joinSearchLabel => 'आपका नाम';

  @override
  String get joinSearchMin => 'अपने नाम के कम से कम 3 अक्षर लिखें।';

  @override
  String get joinNoMatch =>
      'इस नाम से कोई नहीं मिला। स्पेलिंग जाँचें या HR से पूछें।';

  @override
  String joinPhoneEnding(String digits) {
    return 'फ़ोन ••••$digits';
  }

  @override
  String get joinNoPhone => 'कोई फ़ोन नंबर दर्ज नहीं';

  @override
  String get joinIsThisYou => 'क्या यह आप हैं?';

  @override
  String get joinYesThisIsMe => 'हाँ, यह मैं हूँ';

  @override
  String get joinSetLoginTitle => 'अपना लॉगिन बनाएँ';

  @override
  String get joinSetLoginIntro =>
      'आप इसी ईमेल और पासवर्ड से Ray Site में साइन इन करेंगे।';

  @override
  String get joinYourEmail => 'आपका ईमेल';

  @override
  String get joinNotYou => 'आप नहीं हैं?';

  @override
  String get joinSubmit => 'मंज़ूरी के लिए भेजें';

  @override
  String get joinWaitingTitle => 'मंज़ूरी का इंतज़ार';

  @override
  String joinWaitingBody(String name) {
    return 'आपके टीम लीडर $name को पुष्टि करनी है कि यह आप ही हैं। उनकी मंज़ूरी के बाद आप साइन इन कर सकेंगे।';
  }

  @override
  String get joinWaitingBodyNoName =>
      'आपके टीम लीडर को पुष्टि करनी है कि यह आप ही हैं। उनकी मंज़ूरी के बाद आप साइन इन कर सकेंगे।';

  @override
  String get joinCheckNow => 'अभी जाँचें';

  @override
  String get joinStillWaiting =>
      'अभी मंज़ूरी नहीं मिली। थोड़ी देर बाद फिर जाँचें।';

  @override
  String get joinNotApproved => 'मंज़ूरी नहीं मिली; अपने टीम लीडर से पूछें।';

  @override
  String get joinUseAnotherAccount => 'दूसरे खाते से साइन इन करें';

  @override
  String get joinSessionEnded =>
      'जॉइनिंग का समय खत्म हो गया। जॉइनिंग लॉगिन फिर से डालें।';

  @override
  String get errPhoneLoginDisabled =>
      'फ़ोन से साइन इन बंद है। अपने ईमेल और पासवर्ड से साइन इन करें।';

  @override
  String get errJoinInvalid =>
      'जॉइनिंग ईमेल या पासवर्ड गलत है। जॉइनिंग लॉगिन के लिए HR से पूछें।';

  @override
  String get errJoiningDisabled => 'अभी जुड़ना बंद है। HR से पूछें।';

  @override
  String get errEmailInUse => 'यह ईमेल पहले से इस्तेमाल में है।';

  @override
  String get errDeviceInUse =>
      'यह फ़ोन पहले से किसी दूसरे खाते में इस्तेमाल हो रहा है।';

  @override
  String get errDeviceLocked =>
      'यह खाता किसी दूसरे फ़ोन से जुड़ा है। इसे रीसेट करने के लिए अपने टीम लीडर से कहें।';

  @override
  String get errAccountPending =>
      'आपके टीम लीडर ने अभी आपका खाता मंज़ूर नहीं किया है।';

  @override
  String get tabNewJoiners => 'नए सदस्य';

  @override
  String get noNewJoiners => 'कोई नया सदस्य इंतज़ार में नहीं है।';

  @override
  String joinerRequestedOn(String date) {
    return '$date को अनुरोध किया';
  }

  @override
  String get joinerApproved => 'मंज़ूर। अब वे साइन इन कर सकते हैं।';

  @override
  String get joinerRejected => 'जुड़ने का अनुरोध नामंज़ूर किया गया।';

  @override
  String get rejectJoiner => 'नए सदस्य को नामंज़ूर करें';

  @override
  String get resetPhone => 'फ़ोन रीसेट करें';

  @override
  String resetPhoneTitle(String name) {
    return '$name का फ़ोन रीसेट करें?';
  }

  @override
  String get resetPhoneBody =>
      'उनका खाता उस अगले फ़ोन पर चलेगा जिस पर वे साइन इन करेंगे। ऐसा तभी करें जब उनके पास नया फ़ोन हो।';

  @override
  String resetPhoneDone(String name) {
    return '$name का फ़ोन रीसेट हो गया। वे अपने नए फ़ोन पर साइन इन कर सकते हैं।';
  }

  @override
  String get errEmployeeNotFound =>
      'यह व्यक्ति अब सूची में नहीं है। फिर से खोजें या HR से पूछें।';

  @override
  String get errPasswordLength => '8 से 128 अक्षरों का पासवर्ड रखें।';

  @override
  String get errEmailNotAllowed => 'जॉइनिंग ईमेल नहीं, अपना ईमेल डालें।';

  @override
  String get errDeviceIdInvalid =>
      'इस फ़ोन की पहचान नहीं हो सकी। ऐप बंद करके फिर खोलें और दोबारा कोशिश करें।';

  @override
  String get errAlreadyClaimed =>
      'इस नाम से कोई पहले ही जुड़ चुका है। अपने टीम लीडर से पूछें।';

  @override
  String get errClaimDecided => 'इस नए सदस्य पर पहले ही फ़ैसला हो चुका है।';

  @override
  String get errInvalidReason => 'कारण जाँचें और फिर से कोशिश करें।';

  @override
  String get shareErrorLog => 'एरर लॉग भेजें';

  @override
  String get shareErrorLogHint =>
      'ऐप में गड़बड़ी हो तो इसे सपोर्ट को भेजें। इसमें केवल ऐप की गड़बड़ियाँ होती हैं।';

  @override
  String get errorLogEmpty => 'इस फ़ोन पर कोई गड़बड़ी दर्ज नहीं है।';

  @override
  String joinReportsTo(String name) {
    return '$name को रिपोर्ट करते हैं';
  }

  @override
  String get errDayAlreadyRecorded =>
      'यह दिन पहले से दर्ज है। इसे सही करवाने के लिए अपने टीम लीडर से कहें।';

  @override
  String get errPayrollLocked =>
      'इस महीने का पेरोल मंज़ूर हो चुका है। इसे बदलने के लिए HR से कहें।';

  @override
  String get appUpdateTitle => 'अपडेट उपलब्ध है';

  @override
  String appUpdateReady(String version) {
    return 'Ray Site का वर्ज़न $version तैयार है।';
  }

  @override
  String get appUpdateNow => 'अपडेट करें';

  @override
  String get appUpdateLater => 'बाद में';

  @override
  String appUpdateDownloading(int percent) {
    return 'अपडेट डाउनलोड हो रहा है… $percent%';
  }

  @override
  String get appUpdateFailed =>
      'अपडेट डाउनलोड नहीं हो सका। कृपया फिर से कोशिश करें।';

  @override
  String get appUpdateAllowInstall =>
      'Ray Site को ऐप इंस्टॉल करने की अनुमति दें, फिर से अपडेट दबाएँ।';

  @override
  String get tsAddWork => 'काम जोड़ें';

  @override
  String get tsWorkLabel => 'काम';

  @override
  String get tsWorkLabelOptional => 'काम (वैकल्पिक)';

  @override
  String get tsWorkLabelHint => 'जैसे साइट सर्वे, ड्रॉइंग, ऑफिस का काम';

  @override
  String get tsWorkLabelRequired => 'बताएँ कि आपने क्या काम किया';

  @override
  String get tsNoProject => 'कोई प्रोजेक्ट नहीं';

  @override
  String get privacyPolicy => 'गोपनीयता नीति';

  @override
  String get termsOfUse => 'उपयोग की शर्तें';

  @override
  String get support => 'सहायता';

  @override
  String get couldNotOpenPage =>
      'पेज नहीं खुल पाया। देखें कि फ़ोन में ब्राउज़र है या नहीं।';

  @override
  String get deleteAccount => 'मेरा खाता हटाएँ';

  @override
  String get deleteAccountHint => 'अपना खाता हटाने का अनुरोध करें';

  @override
  String get deleteAccountIntro =>
      'अपना Ray Site और RayERP खाता हटाने का अनुरोध भेजें। अनुरोध पूरा होने तक खाता चलता रहेगा और तब तक आप इसे रद्द कर सकते हैं। उसके बाद इसे वापस नहीं लाया जा सकता।';

  @override
  String get deleteAccountErased =>
      'हटाया जाएगा: आपका लॉगिन ईमेल, लॉगिन फ़ोन नंबर और पासवर्ड, इस फ़ोन से जुड़ाव और इसका नोटिफ़िकेशन टोकन। इस फ़ोन पर रुकी हुई हाज़िरी पहले भेज दें।';

  @override
  String get deleteAccountKept =>
      'कानून या वेतन के लिए ज़रूरी समय तक रखे जाएँगे: नौकरी, वेतन, हाज़िरी, छुट्टी, टाइमशीट और साइट के रिकॉर्ड।';

  @override
  String get deleteAccountMore => 'खाता हटाने के बारे में और पढ़ें';

  @override
  String get deleteAccountPassword => 'पुष्टि के लिए आपका पासवर्ड';

  @override
  String get deleteAccountWrongPassword => 'पासवर्ड गलत है।';

  @override
  String get deleteAccountSend => 'हटाने का अनुरोध भेजें';

  @override
  String get deleteAccountSent => 'खाता हटाने का अनुरोध भेज दिया गया।';

  @override
  String deleteAccountPending(String date) {
    return 'आपने $date को अपना खाता हटाने का अनुरोध किया था। काम पूरा होने पर हम आपको ईमेल करेंगे।';
  }

  @override
  String get deleteAccountWithdraw => 'मेरा अनुरोध रद्द करें';

  @override
  String get deleteAccountWithdrawn => 'खाता हटाने का अनुरोध रद्द हो गया।';

  @override
  String get photoGallery => 'फ़ोटो गैलरी';

  @override
  String get photoGalleryHint => 'पिछले 7 दिनों की हाज़िरी की फ़ोटो';

  @override
  String photoGalleryNote(int days) {
    return 'फ़ोटो $days दिन रखी जाती हैं, फिर हटा दी जाती हैं।';
  }

  @override
  String photoGalleryEmpty(int days) {
    return 'पिछले $days दिनों में हाज़िरी की कोई फ़ोटो नहीं।';
  }

  @override
  String get myPhotos => 'मेरी फ़ोटो';

  @override
  String get teamPhotos => 'टीम की फ़ोटो';

  @override
  String get selectPhotos => 'चुनें';

  @override
  String photosSelected(int count) {
    return '$count चुनी गईं';
  }

  @override
  String photoSelectLimit(int count) {
    return 'एक बार में $count तक फ़ोटो चुनें।';
  }

  @override
  String get viewTogether => 'साथ में देखें';

  @override
  String get sharePhotos => 'शेयर करें';

  @override
  String get preparingPhotos => 'फ़ोटो तैयार हो रही हैं...';

  @override
  String get sitePhoto => 'साइट फ़ोटो';

  @override
  String photosCount(int count) {
    return 'फ़ोटो ($count)';
  }

  @override
  String addSitePhotos(int count, int max) {
    return 'साइट फ़ोटो जोड़ें ($count/$max)';
  }
}
