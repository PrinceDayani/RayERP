// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for English (`en`).
class AppLocalizationsEn extends AppLocalizations {
  AppLocalizationsEn([String locale = 'en']) : super(locale);

  @override
  String get appTitle => 'Ray Site';

  @override
  String get retry => 'Retry';

  @override
  String get cancel => 'Cancel';

  @override
  String get close => 'Close';

  @override
  String get done => 'Done';

  @override
  String get remove => 'Remove';

  @override
  String get required => 'Required';

  @override
  String get openSettings => 'Open settings';

  @override
  String somethingWentWrong(String error) {
    return 'Something went wrong: $error';
  }

  @override
  String get serverTimeout =>
      'The server took too long to respond. Check your connection and try again.';

  @override
  String get serverUnreachable =>
      'Cannot reach the RayERP server. Check your internet connection.';

  @override
  String get loginSubtitle =>
      'Sign in with your RayERP account to mark attendance.';

  @override
  String get email => 'Email';

  @override
  String get password => 'Password';

  @override
  String get showPassword => 'Show password';

  @override
  String get hidePassword => 'Hide password';

  @override
  String get signIn => 'Sign in';

  @override
  String get enterEmail => 'Enter your email';

  @override
  String get enterValidEmail => 'Enter a valid email';

  @override
  String get enterPassword => 'Enter your password';

  @override
  String get tabToday => 'Today';

  @override
  String get tabHistory => 'History';

  @override
  String get tabLeave => 'Leave';

  @override
  String get tabTeam => 'Team';

  @override
  String get tabApprovals => 'Approvals';

  @override
  String get account => 'Account';

  @override
  String get profileAndSettings => 'Profile & settings';

  @override
  String get signOut => 'Sign out';

  @override
  String get signedOutLocally =>
      'Signed out on this phone. The server session will expire on its own.';

  @override
  String get unsyncedTitle => 'Entries not synced yet';

  @override
  String unsyncedBody(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count attendance entries haven\'t synced yet.',
      one: '1 attendance entry hasn\'t synced yet.',
    );
    return '$_temp0 It stays saved on this phone and syncs when you sign in again.';
  }

  @override
  String goodMorning(String name) {
    return 'Good morning, $name';
  }

  @override
  String goodAfternoon(String name) {
    return 'Good afternoon, $name';
  }

  @override
  String goodEvening(String name) {
    return 'Good evening, $name';
  }

  @override
  String get notCheckedIn => 'You haven\'t checked in today.';

  @override
  String get checkIn => 'Check in';

  @override
  String get checkOut => 'Check out';

  @override
  String checkedInAt(String time) {
    return 'Checked in at $time';
  }

  @override
  String checkedInOfflineAt(String time) {
    return 'Checked in at $time (offline, waiting to sync)';
  }

  @override
  String get doneForToday => 'Done for today';

  @override
  String get doneForTodayOffline => 'Done for today (offline, waiting to sync)';

  @override
  String get privacyNote =>
      'Your location and the stamped photo are saved with your attendance for your approver. You can also share the photo to your site WhatsApp group.';

  @override
  String get addPhotoProof => 'Add photo proof';

  @override
  String get photoProofHint =>
      'The photo is stamped with time and location and sent with your attendance.';

  @override
  String get photoOfSite => 'Photo of site';

  @override
  String get selfie => 'Selfie';

  @override
  String get photoRequired => 'A photo is required to mark attendance.';

  @override
  String get stepGps => 'Getting a precise GPS fix...';

  @override
  String get stepCamera => 'Opening camera...';

  @override
  String get stepCheckingIn => 'Checking in...';

  @override
  String get stepCheckingOut => 'Checking out...';

  @override
  String get stepStamping => 'Stamping photo...';

  @override
  String get stepSubmitting => 'Submitting...';

  @override
  String get locationNeeded => 'Location needed';

  @override
  String get savedOffline =>
      'No connection. Saved on this phone; it will sync automatically.';

  @override
  String pendingSync(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count entries waiting to sync',
      one: '1 entry waiting to sync',
    );
    return '$_temp0';
  }

  @override
  String get syncNow => 'Sync now';

  @override
  String syncedCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Synced $count offline entries.',
      one: 'Synced 1 offline entry.',
    );
    return '$_temp0';
  }

  @override
  String syncRejected(String message) {
    return 'Not accepted by the server: $message';
  }

  @override
  String pendingPhotos(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count photos waiting to upload',
      one: '1 photo waiting to upload',
    );
    return '$_temp0';
  }

  @override
  String get sharePromptAttendance =>
      'This photo is sent with your attendance for approval. You can also share it to your site WhatsApp group.';

  @override
  String get checkInPhoto => 'Check-in photo';

  @override
  String get checkOutPhoto => 'Check-out photo';

  @override
  String distanceFromSite(int meters) {
    return '$meters m from the work location';
  }

  @override
  String outsideSiteArea(int meters) {
    return 'Outside the work location area ($meters m away)';
  }

  @override
  String get locGpsOff => 'Turn on location (GPS) to mark attendance.';

  @override
  String get locBlocked =>
      'Location access is blocked for Ray Site. Allow it in app settings to mark attendance.';

  @override
  String get locPermissionNeeded =>
      'Location permission is needed to mark attendance.';

  @override
  String get locPreciseNeeded =>
      'Ray Site needs your precise location. Turn on \"Use precise location\" for Ray Site in settings.';

  @override
  String get locNoFix =>
      'Could not get a GPS fix. Move to an open area and try again.';

  @override
  String get locUnverified =>
      'Could not confirm how precise your location is. Move to an open area and try again.';

  @override
  String locTooCoarse(int meters, int max) {
    return 'Your location is only accurate to about $meters m (needs $max m or better). Move outdoors or near a window and try again.';
  }

  @override
  String get checkedInTitle => 'Checked in';

  @override
  String get checkedOutTitle => 'Checked out';

  @override
  String get reportSubmittedTitle => 'Report submitted';

  @override
  String get sharePrompt =>
      'Send this photo to your site WhatsApp group. It is not uploaded anywhere else.';

  @override
  String get shareToWhatsApp => 'Share to WhatsApp';

  @override
  String couldNotShare(String error) {
    return 'Could not open sharing: $error';
  }

  @override
  String get statusPresent => 'Present';

  @override
  String get statusLate => 'Late';

  @override
  String get statusHalfDay => 'Half day';

  @override
  String get statusAbsent => 'Absent';

  @override
  String get approvalPending => 'Pending approval';

  @override
  String get approvalApproved => 'Approved';

  @override
  String get approvalRejected => 'Rejected';

  @override
  String get locationIn => 'In';

  @override
  String get locationOut => 'Out';

  @override
  String get mockLocation => 'Device reported a mock location';

  @override
  String get openInMaps => 'Open in maps';

  @override
  String get noMapsApp =>
      'No maps app or browser available to open this location.';

  @override
  String couldNotOpenMaps(String error) {
    return 'Could not open maps: $error';
  }

  @override
  String noteLabel(String note) {
    return 'Note: $note';
  }

  @override
  String rejectedReason(String reason) {
    return 'Rejected: $reason';
  }

  @override
  String get recordedOffline => 'Recorded offline';

  @override
  String overtimeShort(String duration) {
    return '+$duration overtime';
  }

  @override
  String get previousMonth => 'Previous month';

  @override
  String get nextMonth => 'Next month';

  @override
  String get listView => 'List';

  @override
  String get calendarView => 'Calendar';

  @override
  String noAttendanceIn(String month) {
    return 'No attendance recorded in $month.';
  }

  @override
  String noAttendanceOn(String day) {
    return 'No attendance on $day.';
  }

  @override
  String get request => 'Request';

  @override
  String get requestSent => 'Request sent for approval.';

  @override
  String get summaryPresent => 'Present days';

  @override
  String get summaryLate => 'Late';

  @override
  String get summaryHalfDays => 'Half days';

  @override
  String get summaryTotalHours => 'Total hours';

  @override
  String get summaryOvertime => 'Overtime';

  @override
  String get summaryPending => 'Pending';

  @override
  String get exportMonth => 'Share month report';

  @override
  String get exportPdf => 'PDF report';

  @override
  String get exportCsv => 'CSV (Excel / Sheets)';

  @override
  String get exportNothing => 'Nothing to export for this month.';

  @override
  String get legendLeave => 'Leave';

  @override
  String get requestTitle => 'Request attendance';

  @override
  String get requestIntro =>
      'For a day you could not check in from the app. Your manager reviews every request.';

  @override
  String get date => 'Date';

  @override
  String get checkInTime => 'Check-in time';

  @override
  String get checkOutTime => 'Check-out time';

  @override
  String get notIncluded => 'Not included';

  @override
  String get changeCheckOutTime => 'Change check-out time';

  @override
  String get status => 'Status';

  @override
  String get reason => 'Reason';

  @override
  String get requestReasonHint => 'Why attendance was not marked in the app';

  @override
  String get requestReasonTooShort => 'Give a short reason for your manager';

  @override
  String get checkOutAfterCheckIn => 'Check-out must be after check-in.';

  @override
  String get sendForApproval => 'Send for approval';

  @override
  String pendingCount(int count) {
    return '$count pending';
  }

  @override
  String get nothingToReview =>
      'Nothing to review. New check-ins and requests appear here.';

  @override
  String get loadMore => 'Load more';

  @override
  String get reject => 'Reject';

  @override
  String get approve => 'Approve';

  @override
  String get rejectTitle => 'Reject attendance';

  @override
  String get shownToEmployee => 'Shown to the employee';

  @override
  String get attendanceApproved => 'Attendance approved.';

  @override
  String get attendanceRejected => 'Attendance rejected.';

  @override
  String get noLocationManual => 'No location: submitted as a manual request';

  @override
  String get employeeFallback => 'Employee';

  @override
  String get leaveTypeSick => 'Sick';

  @override
  String get leaveTypeVacation => 'Vacation';

  @override
  String get leaveTypePersonal => 'Personal';

  @override
  String get leaveTypeMaternity => 'Maternity';

  @override
  String get leaveTypePaternity => 'Paternity';

  @override
  String get leaveTypeEmergency => 'Emergency';

  @override
  String get myLeaves => 'My leave requests';

  @override
  String get noLeaves => 'No leave requests yet.';

  @override
  String get applyLeave => 'Apply for leave';

  @override
  String get leaveStatusPending => 'Pending';

  @override
  String get leaveStatusApproved => 'Approved';

  @override
  String get leaveStatusRejected => 'Rejected';

  @override
  String get leaveStatusCancelled => 'Cancelled';

  @override
  String leaveDays(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count days',
      one: '1 day',
    );
    return '$_temp0';
  }

  @override
  String get leaveType => 'Leave type';

  @override
  String get leaveDates => 'Dates';

  @override
  String get leaveReasonHint => 'Reason for leave';

  @override
  String get leaveSubmitted => 'Leave request sent.';

  @override
  String get teamCheckedIn => 'Checked in';

  @override
  String get teamLate => 'Late';

  @override
  String get teamNotYet => 'Not yet';

  @override
  String teamOfTotal(int present, int total) {
    return '$present of $total';
  }

  @override
  String get notCheckedInYet => 'Not checked in yet';

  @override
  String get everyoneCheckedIn => 'Everyone has checked in.';

  @override
  String get nobodyCheckedIn => 'Nobody has checked in yet.';

  @override
  String get reportTitle => 'Daily site report';

  @override
  String get project => 'Project';

  @override
  String get noProjects =>
      'You are not on any project yet. Ask your manager to add you.';

  @override
  String get reportDate => 'Report date';

  @override
  String get activities => 'Work done';

  @override
  String get addActivity => 'Add work item';

  @override
  String get activityDescription => 'What was done';

  @override
  String get category => 'Category';

  @override
  String get hours => 'Hours';

  @override
  String get invalidHours => 'Enter hours, e.g. 2.5';

  @override
  String get catConstruction => 'Construction';

  @override
  String get catProcurement => 'Procurement';

  @override
  String get catDesign => 'Design';

  @override
  String get catInspection => 'Inspection';

  @override
  String get catAdministrative => 'Administrative';

  @override
  String get catOther => 'Other';

  @override
  String get blockers => 'Blockers';

  @override
  String get addBlocker => 'Add blocker';

  @override
  String get blockerDescription => 'What is blocking work';

  @override
  String get severity => 'Severity';

  @override
  String get sevLow => 'Low';

  @override
  String get sevMedium => 'Medium';

  @override
  String get sevHigh => 'High';

  @override
  String get sevCritical => 'Critical';

  @override
  String get nextSteps => 'Next steps (one per line)';

  @override
  String get notes => 'Notes';

  @override
  String get addSitePhoto => 'Add site photo';

  @override
  String get sitePhotoAdded => 'Site photo added';

  @override
  String get submitReport => 'Submit report';

  @override
  String get reportNeedsActivity => 'Add at least one work item.';

  @override
  String get reportSubmitted => 'Report submitted.';

  @override
  String get employeeCode => 'Employee ID';

  @override
  String get role => 'Role';

  @override
  String get changePassword => 'Change password';

  @override
  String get currentPassword => 'Current password';

  @override
  String get newPassword => 'New password';

  @override
  String get confirmPassword => 'Confirm new password';

  @override
  String get passwordTooShort => 'At least 6 characters';

  @override
  String get passwordsDontMatch => 'Passwords don\'t match';

  @override
  String get passwordChanged => 'Password changed.';

  @override
  String get updatePassword => 'Update password';

  @override
  String get reminders => 'Reminders';

  @override
  String get checkoutReminder => 'Check-out reminder';

  @override
  String get checkoutReminderHint =>
      'If you\'re still checked in 9 hours after checking in';

  @override
  String get checkinReminder => 'Daily check-in reminder';

  @override
  String checkinReminderHint(String time) {
    return 'At $time, unless you\'ve already checked in';
  }

  @override
  String get notificationsDenied =>
      'Notifications are turned off for Ray Site. Turn them on in your phone settings.';

  @override
  String get language => 'Language';

  @override
  String get languageSystem => 'Phone language';

  @override
  String get reminderCheckoutTitle => 'Still checked in?';

  @override
  String get reminderCheckoutBody =>
      'You checked in 9 hours ago. Check out in Ray Site when you leave the site.';

  @override
  String get reminderCheckinTitle => 'Check in to Ray Site';

  @override
  String get reminderCheckinBody =>
      'Mark today\'s attendance when you reach the site.';

  @override
  String get wordPending => 'Pending';

  @override
  String get wordApproved => 'Approved';

  @override
  String get wordRejected => 'Rejected';

  @override
  String get wordFulfilled => 'Fulfilled';

  @override
  String get wordOpen => 'Open';

  @override
  String get wordAcknowledged => 'Acknowledged';

  @override
  String get wordResolved => 'Resolved';

  @override
  String get tierManagement => 'Management';

  @override
  String get tierTeamLeader => 'Team leader';

  @override
  String get tierTeamMember => 'Team member';

  @override
  String get tierOffice => 'Office';

  @override
  String get tierNotSet => 'Tier not set';

  @override
  String get tierLabel => 'Tier';

  @override
  String get reportsToLabel => 'Reports to';

  @override
  String reportsTo(String name) {
    return 'Reports to $name';
  }

  @override
  String get sectionSite => 'Site work';

  @override
  String get materialRequests => 'Material requests';

  @override
  String get materialRequestsHint =>
      'Ask for materials or equipment for your site';

  @override
  String get safetyReports => 'Safety reports';

  @override
  String get safetyReportsHint => 'Report hazards, near misses and injuries';

  @override
  String get announcements => 'Announcements';

  @override
  String get announcementsHint => 'Notices from management';

  @override
  String get announcementsHintManagement =>
      'Send notices to everyone or one team';

  @override
  String get myLeave => 'My leave';

  @override
  String get myLeaveHint => 'Apply for leave and see your requests';

  @override
  String get poweredBy => 'Ray Site by Ray Infrastructures Pvt. Ltd.';

  @override
  String get notifications => 'Notifications';

  @override
  String get markAllRead => 'Mark all read';

  @override
  String get noNotifications => 'You\'re all caught up.';

  @override
  String audienceTeamOf(String name) {
    return 'Team $name';
  }

  @override
  String get audienceEveryone => 'Everyone';

  @override
  String get audienceOneTeam => 'One team';

  @override
  String get newAnnouncement => 'New announcement';

  @override
  String get noAnnouncements => 'No announcements yet.';

  @override
  String get announcementSent => 'Announcement sent.';

  @override
  String get noTeamLeaders =>
      'No team leaders yet. HR sets the tier in each employee profile.';

  @override
  String get teamLeader => 'Team leader';

  @override
  String peopleCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count people',
      one: '1 person',
    );
    return '$_temp0';
  }

  @override
  String get announcementTitle => 'Title';

  @override
  String get announcementBody => 'Message';

  @override
  String get sendAnnouncement => 'Send announcement';

  @override
  String get urgent => 'Urgent';

  @override
  String get urgentHint => 'Work is stopped or will stop without it';

  @override
  String neededByOn(String day) {
    return 'Needed by $day';
  }

  @override
  String decidedBy(String name) {
    return 'Decided by $name';
  }

  @override
  String get newRequest => 'New request';

  @override
  String get noMaterialRequests => 'No material requests yet.';

  @override
  String get rejectRequest => 'Reject request';

  @override
  String get markFulfilled => 'Mark fulfilled';

  @override
  String get requestSentToManagement => 'Request sent to management.';

  @override
  String get materialsNeeded => 'What do you need?';

  @override
  String get itemName => 'Item';

  @override
  String get itemNameHint => 'e.g. Cement (OPC 53)';

  @override
  String get quantity => 'Quantity';

  @override
  String get unit => 'Unit';

  @override
  String get unitHint => 'bags, pcs, m';

  @override
  String get addItem => 'Add item';

  @override
  String get projectOptional => 'Project (optional)';

  @override
  String get neededBy => 'Needed by';

  @override
  String get notSet => 'Not set';

  @override
  String get sendRequest => 'Send request';

  @override
  String get incHazard => 'Hazard';

  @override
  String get incNearMiss => 'Near miss';

  @override
  String get incInjury => 'Injury';

  @override
  String get incPropertyDamage => 'Property damage';

  @override
  String get whereLabel => 'Where';

  @override
  String get whenLabel => 'When';

  @override
  String acknowledgedBy(String name) {
    return 'Acknowledged by $name';
  }

  @override
  String resolvedBy(String name) {
    return 'Resolved by $name';
  }

  @override
  String get reportIssue => 'Report a safety issue';

  @override
  String get noSafetyReports => 'No safety reports. Stay safe!';

  @override
  String get resolveIssue => 'Resolve safety issue';

  @override
  String get whatWasDone => 'What was done';

  @override
  String get resolve => 'Resolve';

  @override
  String get acknowledge => 'Acknowledge';

  @override
  String get whatHappened => 'What happened?';

  @override
  String get describeIssue => 'Describe the issue';

  @override
  String get describeIssueHint => 'What, where exactly, and who is at risk';

  @override
  String get addPhotoOptional => 'Add a photo (optional)';

  @override
  String get photoSharedNotUploaded =>
      'Stamped and shared by you on WhatsApp; never uploaded';

  @override
  String get sendSafetyReport => 'Send safety report';

  @override
  String get safetyReportSent => 'Safety report sent';

  @override
  String get tabAttendance => 'Attendance';

  @override
  String get tabMaterials => 'Materials';

  @override
  String get tabSafety => 'Safety';

  @override
  String get rejectLeave => 'Reject leave';

  @override
  String get leaveApproved => 'Leave approved.';

  @override
  String get leaveRejected => 'Leave rejected.';

  @override
  String get tabDashboard => 'Dashboard';

  @override
  String get tabTimesheet => 'Timesheet';

  @override
  String get tabSiteReports => 'Site reports';

  @override
  String get tabMore => 'More';

  @override
  String get todayHeading => 'Today';

  @override
  String presentOfTotal(int total) {
    return 'Present of $total';
  }

  @override
  String get thisMonth => 'This month';

  @override
  String get lateDays => 'Late days';

  @override
  String get waitingOnYou => 'Waiting on you';

  @override
  String get openApprovals => 'Open approvals';

  @override
  String get openSafetyIssues => 'Open safety issues';

  @override
  String get presenceTrend => 'People present each day';

  @override
  String peakDay(int count, String day) {
    return 'Peak: $count on $day';
  }

  @override
  String get noSiteReports => 'No site reports from your team yet.';

  @override
  String get nextStepsLabel => 'Next';

  @override
  String get exportTeamMonth => 'Share team report';

  @override
  String get noTeamMembers => 'No one reports to you yet.';

  @override
  String get person => 'Person';

  @override
  String daysShort(int count) {
    return '${count}d';
  }

  @override
  String get quickActions => 'Quick actions';

  @override
  String get actionSiteReport => 'Site report';

  @override
  String get actionMaterials => 'Materials';

  @override
  String get actionSafety => 'Safety issue';

  @override
  String get actionLeave => 'Leave';

  @override
  String get latestAnnouncement => 'Latest announcement';

  @override
  String get seeAll => 'See all';

  @override
  String get legendToday => 'Today';

  @override
  String get backToToday => 'Back to this month';

  @override
  String get onLeaveThatDay => 'On approved leave this day.';

  @override
  String get monthSummary => 'Month summary';

  @override
  String get mobileNumber => 'Mobile number';

  @override
  String get enterMobile => 'Enter your 10-digit mobile number';

  @override
  String get sendCode => 'Send code';

  @override
  String get smsCode => 'SMS code';

  @override
  String get emailCode => 'Email code';

  @override
  String get enterOtp => 'Enter the 6-digit code';

  @override
  String get verifyAndSignIn => 'Verify and sign in';

  @override
  String get resendCode => 'Resend code';

  @override
  String resendIn(int seconds) {
    return 'Resend in ${seconds}s';
  }

  @override
  String get emailCodeInstead => 'Email me a code instead';

  @override
  String smsCodeSentTo(String phone) {
    return 'Code sent by SMS to $phone';
  }

  @override
  String get emailCodeSent =>
      'If this number is registered, a login code has been sent to its email.';

  @override
  String get usePasswordLogin => 'Sign in with email and password';

  @override
  String get usePhoneLogin => 'Sign in with mobile number';

  @override
  String get smsWrongCode => 'Wrong code. Check the SMS and try again.';

  @override
  String get smsExpired => 'The code has expired. Send a new one.';

  @override
  String get smsTooMany =>
      'Too many attempts. Try again later or use the email code.';

  @override
  String get smsFailed =>
      'Could not verify the phone number. Try again or use the email code.';
}
