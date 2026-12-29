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
  String get checkOutOptional => 'Check out (optional)';

  @override
  String get checkOutOptionalHint =>
      'You are marked present. Check out only if you want your hours recorded.';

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
  String get sharePrompt => 'Send this photo to your site WhatsApp group.';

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
  String get passwordTooShort => 'At least 8 characters';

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
    return 'At $time on working days, unless you\'ve already checked in';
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
      'Stamped with when and where it was taken, and uploaded with the report';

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

  @override
  String get tsTabHours => 'Hours';

  @override
  String get tsTabApprovals => 'Timesheets';

  @override
  String get tsTabTeam => 'Work hours';

  @override
  String get tsPreviousWeek => 'Previous week';

  @override
  String get tsNextWeek => 'Next week';

  @override
  String get tsThisWeek => 'This week';

  @override
  String get tsStatusDraft => 'Draft';

  @override
  String get tsStatusSubmitted => 'Submitted';

  @override
  String get tsWeekTotal => 'Week total';

  @override
  String tsAttended(String hours) {
    return 'Attended $hours';
  }

  @override
  String get tsNoAttendance => 'No attendance hours';

  @override
  String tsOverAttended(String attended) {
    return 'Logged more than the $attended attended. Check this day\'s hours.';
  }

  @override
  String get tsLoggedWithoutAttendance =>
      'Hours logged on a day without attendance hours (no check-in or no check-out). Check this day\'s hours.';

  @override
  String get tsNoHours => 'No hours logged';

  @override
  String get tsTapDayToLog => 'Tap a day to log your hours.';

  @override
  String get tsSubmitWeek => 'Submit week';

  @override
  String get tsSubmitTitle => 'Submit this week?';

  @override
  String tsSubmitBody(String hours, String week) {
    return '$hours for $week will go to your team leader for approval. You can\'t change them unless you recall the week before it is reviewed.';
  }

  @override
  String get tsSubmit => 'Submit';

  @override
  String get tsSubmitted => 'Week sent to your team leader.';

  @override
  String get tsRecallWeek => 'Recall week';

  @override
  String get tsRecalled => 'Week recalled. You can change it now.';

  @override
  String get tsLockedSubmitted =>
      'Waiting for your team leader. Recall the week to change it.';

  @override
  String get tsLockedApproved =>
      'Approved. This week can no longer be changed.';

  @override
  String get tsLocked => 'This week can\'t be changed.';

  @override
  String tsSubmittedAt(String time) {
    return 'Submitted $time';
  }

  @override
  String get tsAddProject => 'Add project';

  @override
  String get tsNoEntries =>
      'No hours logged for this day. Add a project to start.';

  @override
  String get tsTask => 'Task (optional)';

  @override
  String get tsNoTask => 'No specific task';

  @override
  String get tsChooseTask => 'Choose a task';

  @override
  String get tsDescription => 'What did you work on? (optional)';

  @override
  String get tsLessHours => 'Half an hour less';

  @override
  String get tsMoreHours => 'Half an hour more';

  @override
  String get tsDayTotal => 'Day total';

  @override
  String get tsDayOver24 => 'A day can\'t have more than 24 hours.';

  @override
  String get tsSaveHours => 'Save hours';

  @override
  String get tsSaved => 'Hours saved.';

  @override
  String get tsDiscardTitle => 'Discard changes?';

  @override
  String get tsDiscardBody => 'Your changes to this day haven\'t been saved.';

  @override
  String get tsDiscard => 'Discard';

  @override
  String get tsKeepEditing => 'Keep editing';

  @override
  String get tsConnectToSave =>
      'No connection. Connect to the internet to save.';

  @override
  String get tsErrWeekLocked =>
      'This week has been submitted or approved, so it can\'t be changed.';

  @override
  String get tsErrProjectNotAllowed =>
      'You can\'t log hours to this project. Ask your manager to add you to it.';

  @override
  String get tsErrNoEmployee =>
      'Your account isn\'t linked to an employee record. Ask HR to link it.';

  @override
  String get tsChooseProject => 'Choose project';

  @override
  String get tsSearchProjects => 'Search projects';

  @override
  String get tsSearchHint => 'Type 2 or more letters to search';

  @override
  String get tsNoProjectsHint =>
      'You\'re not on any project team yet. Ask your project manager to add you to the project team.';

  @override
  String get tsErrWeekNotSubmitted =>
      'This week is no longer waiting for approval. Pull down to refresh.';

  @override
  String tsNoProjectsFound(String query) {
    return 'No projects found for $query.';
  }

  @override
  String get tsNothingSubmitted =>
      'No timesheets waiting. Submitted weeks appear here.';

  @override
  String get tsNoTeamWeeks => 'No timesheets for this week yet.';

  @override
  String get tsRejectTitle => 'Reject timesheet';

  @override
  String get tsReasonTooShort => 'Give a reason of at least 3 characters';

  @override
  String get tsApproved => 'Timesheet approved.';

  @override
  String get tsRejected => 'Timesheet rejected.';

  @override
  String get tsHoursWorked => 'Hours worked';

  @override
  String get tsAbsentHint =>
      'Absent counts past days, except Sundays, with no attendance or approved leave.';

  @override
  String get errSessionExpired =>
      'Your session has expired. Please sign in again.';

  @override
  String get errNotAllowed => 'You don\'t have permission to do this.';

  @override
  String get errTooManyRequests =>
      'Too many attempts. Please wait a minute and try again.';

  @override
  String get errServer =>
      'The server had a problem. Please try again in a few minutes.';

  @override
  String get errUnexpectedReply =>
      'The app could not read the server\'s reply. Please try again, or update the app.';

  @override
  String syncRequestedCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other:
          '$count days reached the server after 24 hours and were sent as attendance requests.',
      one: '1 day reached the server after 24 hours and was sent as an attendance request.',
    );
    return '$_temp0';
  }

  @override
  String syncNeedsActionCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count check-ins were not accepted. See the Today screen.',
      one: '1 check-in was not accepted. See the Today screen.',
    );
    return '$_temp0';
  }

  @override
  String get refusedTitle => 'Not accepted by the server';

  @override
  String get refusedHint =>
      'Send them as an attendance request for your approver, or discard them.';

  @override
  String refusedCheckIn(String when) {
    return 'Check-in · $when';
  }

  @override
  String refusedCheckOut(String when) {
    return 'Check-out · $when';
  }

  @override
  String get refusedRequestNote =>
      'Marked in the Ray Site app; the server did not accept the mark.';

  @override
  String get sendAsRequest => 'Send as request';

  @override
  String get markDiscard => 'Discard';

  @override
  String get discardMarksTitle => 'Discard these marks?';

  @override
  String get discardMarksBody =>
      'They will be removed from this phone and not sent.';

  @override
  String get recoverFinishing => 'Finishing the check-in that was interrupted…';

  @override
  String get recoverTitle => 'Unfinished attendance';

  @override
  String recoverCheckInBody(String time) {
    return 'Your check-in at $time stopped before the photo was saved. Take the photo now to finish it.';
  }

  @override
  String recoverCheckOutBody(String time) {
    return 'Your check-out at $time stopped before the photo was saved. Take the photo now to finish it.';
  }

  @override
  String get recoverDiscarded =>
      'An unfinished check-in from earlier was discarded. Please mark again.';

  @override
  String get markTakePhoto => 'Take photo';

  @override
  String todayFromPhone(String time) {
    return 'Shown from this phone (saved $time). It updates when the server is reachable.';
  }

  @override
  String checkedInYesterdayAt(String time) {
    return 'Checked in yesterday at $time';
  }

  @override
  String get officeNoProject => 'Office (no project)';

  @override
  String projectNamed(String name) {
    return 'Project: $name';
  }

  @override
  String get chooseProject => 'Book this check-in to';

  @override
  String get projectsUnavailable =>
      'Projects could not be loaded. Check your connection and try again.';

  @override
  String get locSendRequestInstead => 'Send request instead';

  @override
  String get locRequestNote =>
      'GPS could not get a precise fix where I am working, so I am sending this as a request.';

  @override
  String sitePhotoLimit(int count) {
    return 'You can add up to $count more photos.';
  }

  @override
  String get sitePhotos => 'Site photos';

  @override
  String extraPhotosAdded(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count more photos added; they upload with your attendance.',
      one: '1 more photo added; it uploads with your attendance.',
    );
    return '$_temp0';
  }

  @override
  String get addMorePhotos => 'Add more photos';

  @override
  String photosSwipe(int count) {
    return '$count photos - swipe to see each';
  }

  @override
  String get editReportTitle => 'Edit daily report';

  @override
  String get myReports => 'My reports';

  @override
  String get myReportsEmpty => 'You have not sent any daily reports yet.';

  @override
  String get reportExistsForDay =>
      'You already sent a report for this project on this day.';

  @override
  String get reportExistsAcknowledged =>
      'Your report for this day was acknowledged and can no longer be changed.';

  @override
  String get editIt => 'Edit it';

  @override
  String get viewIt => 'View';

  @override
  String get openExistingReportTitle => 'Report already sent';

  @override
  String get openExistingReportBody =>
      'There is already a report for this project on this day. Open it to edit? What you typed here is replaced by that report; your new photos stay.';

  @override
  String get openReport => 'Open report';

  @override
  String get editingReport => 'You are editing the report you sent.';

  @override
  String get saveChanges => 'Save changes';

  @override
  String get reportUpdated => 'Report updated.';

  @override
  String get sectionWeather => 'Weather';

  @override
  String get weatherClear => 'Clear';

  @override
  String get weatherCloudy => 'Cloudy';

  @override
  String get weatherRain => 'Rain';

  @override
  String get weatherHeavyRain => 'Heavy rain';

  @override
  String get weatherRemarks => 'Weather remarks';

  @override
  String get sectionManpower => 'Manpower';

  @override
  String get addTrade => 'Add trade';

  @override
  String get trade => 'Trade';

  @override
  String get tradeMason => 'Mason';

  @override
  String get tradeCarpenter => 'Carpenter';

  @override
  String get tradeBarBender => 'Bar bender';

  @override
  String get tradeHelper => 'Helper';

  @override
  String get tradeOperator => 'Operator';

  @override
  String get tradeSupervisor => 'Supervisor';

  @override
  String get tradeEngineer => 'Engineer';

  @override
  String get ownCount => 'Own staff';

  @override
  String get subcontractorCount => 'Subcontractor';

  @override
  String workersCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count workers',
      one: '1 worker',
    );
    return '$_temp0';
  }

  @override
  String get invalidCount => 'Enter a whole number';

  @override
  String get sectionEquipment => 'Equipment';

  @override
  String get addEquipment => 'Add equipment';

  @override
  String get equipmentName => 'Machine or equipment';

  @override
  String get workingHours => 'Working hours';

  @override
  String get idleHours => 'Idle hours';

  @override
  String get equipmentHoursTooMany =>
      'Working and idle hours add up to more than 24.';

  @override
  String get sectionMaterialsReceived => 'Materials received';

  @override
  String get sectionMaterialsConsumed => 'Materials consumed';

  @override
  String get addMaterial => 'Add material';

  @override
  String get sectionHindrances => 'Hindrances';

  @override
  String get addHindrance => 'Add hindrance';

  @override
  String get hindranceDescription => 'What stopped work';

  @override
  String get fromTime => 'From';

  @override
  String get toTime => 'To';

  @override
  String get cause => 'Cause';

  @override
  String get causeClient => 'Client';

  @override
  String get causeWeather => 'Weather';

  @override
  String get causeMaterial => 'Material';

  @override
  String get causeLabour => 'Labour';

  @override
  String get causeEquipment => 'Equipment';

  @override
  String get causeDesign => 'Design / drawings';

  @override
  String hindranceTimesInvalid(int number) {
    return 'Hindrance $number: set both times; \"To\" must be after \"From\".';
  }

  @override
  String get sectionSafety => 'Safety observations';

  @override
  String get safetyObservationsHint =>
      'Unsafe acts or conditions seen, toolbox talk held';

  @override
  String get sectionTemplate => 'Project report form';

  @override
  String get templateLoadFailed =>
      'Could not load this project\'s report form.';

  @override
  String templateNeedsCategories(String categories) {
    return 'This project needs work entered under: $categories';
  }

  @override
  String get templateNeedsBlockers =>
      'This project needs at least one blocker entry.';

  @override
  String get templateNeedsNextSteps =>
      'This project needs at least one next step.';

  @override
  String get templateNeedsFinancials =>
      'This project needs payments or invoices reported.';

  @override
  String templateNeedsPhoto(String field) {
    return '$field: add a site photo below.';
  }

  @override
  String get sectionFinancials => 'Payments and invoices';

  @override
  String get paymentsProcessed => 'Payments processed';

  @override
  String get invoicesReceived => 'Invoices received';

  @override
  String get vendor => 'Vendor';

  @override
  String get paymentReference => 'Payment reference';

  @override
  String get invalidNumber => 'Enter a number';

  @override
  String get photoFieldHint => 'Attach it under Site photos below.';

  @override
  String get pickDate => 'Pick a date';

  @override
  String get pickBoqItem => 'Link to BOQ item';

  @override
  String get searchBoq => 'Search BOQ items';

  @override
  String get unlinkBoq => 'Not linked to BOQ';

  @override
  String get quantityDone => 'Quantity done';

  @override
  String get quantityDoneHint => 'e.g. 20 m³ of PCC';

  @override
  String get sectionNotes => 'Next steps and notes';

  @override
  String photosAlreadyAttached(int count) {
    return '$count already on the report';
  }

  @override
  String photosLimit(int max) {
    return 'Up to $max photos';
  }

  @override
  String get photoNoLocation => 'Location unavailable';

  @override
  String get photoSavedWithoutLocation =>
      'No GPS fix: the photo is kept and stamped \"location unavailable\".';

  @override
  String get photosRetryHint =>
      'They upload by themselves when the connection allows.';

  @override
  String get photoNotUploaded => 'Photo not uploaded';

  @override
  String get dismiss => 'Dismiss';

  @override
  String get reportSavedPhotosUploading =>
      'Report saved. Photos are uploading.';

  @override
  String get safetyReportSentPhotosUploading =>
      'Safety report sent. Photos are uploading.';

  @override
  String get photosUploadFailed =>
      'Some photos could not be uploaded yet. Retry from the report list.';

  @override
  String get sharePromptReport =>
      'Your photos are saved with the report in RayERP. You can also share them to your site WhatsApp group.';

  @override
  String get unsentFormTitle => 'Keep this form?';

  @override
  String get unsentFormBody =>
      'It has not been sent. Keep it as a draft to finish later, or discard it.';

  @override
  String get keepDraft => 'Keep draft';

  @override
  String get discardDraft => 'Discard';

  @override
  String get draftRestored => 'Your unsent draft was restored.';

  @override
  String get reportDetailTitle => 'Daily report';

  @override
  String get editReport => 'Edit report';

  @override
  String get wordSubmitted => 'Submitted';

  @override
  String get wordDraft => 'Draft';

  @override
  String get wordInvestigating => 'Under investigation';

  @override
  String get wordClosed => 'Closed';

  @override
  String get wordReceived => 'Received';

  @override
  String photoTakenAt(String time) {
    return 'Taken $time';
  }

  @override
  String incidentPhotoCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count photos',
      one: '1 photo',
    );
    return '$_temp0';
  }

  @override
  String get cancelRequest => 'Cancel request';

  @override
  String get cancelRequestConfirm =>
      'Withdraw this request? Management will no longer see it.';

  @override
  String get keepIt => 'No, keep it';

  @override
  String get requestCancelled => 'Request cancelled.';

  @override
  String get markReceived => 'Mark received';

  @override
  String get receivedNoteLabel =>
      'Note (optional): what arrived, any shortfall';

  @override
  String get materialsMarkedReceived => 'Marked as received.';

  @override
  String receivedNoteLine(String note) {
    return 'On receipt: $note';
  }

  @override
  String get fixHighlighted => 'Fix the fields marked in red.';

  @override
  String get leaveBalanceTitle => 'Leave balance';

  @override
  String leaveBalanceLeft(String left, String total) {
    return '$left of $total left';
  }

  @override
  String leaveBalanceDetail(String used, String pending) {
    return 'Used $used  |  Waiting $pending';
  }

  @override
  String leaveDaysFraction(String count) {
    return '$count days';
  }

  @override
  String get halfDay => 'Half day';

  @override
  String get halfDayFirst => 'First half';

  @override
  String get halfDaySecond => 'Second half';

  @override
  String get halfDayFirstLabel => 'Half day (first half)';

  @override
  String get halfDaySecondLabel => 'Half day (second half)';

  @override
  String get leaveCounting => 'Counting leave days...';

  @override
  String leaveCharged(String days) {
    return 'Leave days: $days';
  }

  @override
  String leaveWeeklyOffsFree(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count weekly offs are not counted',
      one: '1 weekly off is not counted',
    );
    return '$_temp0';
  }

  @override
  String leaveHolidaysFree(String names) {
    return 'Holidays not counted: $names';
  }

  @override
  String get leaveAllDaysCount =>
      'Weekly offs and holidays count as leave days.';

  @override
  String get leaveOnlyDaysOff =>
      'These dates are all weekly offs or holidays. Choose working days.';

  @override
  String leaveOverBalance(String left) {
    return 'This is more than the $left days left of this leave. Your manager decides.';
  }

  @override
  String get leaveCountFailed =>
      'Couldn\'t count the days now. They are counted when you send.';

  @override
  String get cancelLeave => 'Cancel leave';

  @override
  String get cancelLeaveTitle => 'Cancel this leave?';

  @override
  String get cancelLeaveBody =>
      'Your manager will be told. You can apply again later.';

  @override
  String get keepLeave => 'Keep leave';

  @override
  String get leaveCancelled => 'Leave cancelled.';

  @override
  String get reasonOptional => 'Reason (optional)';

  @override
  String get selectForBulk => 'Select';

  @override
  String get selectAll => 'Select all';

  @override
  String get clearSelection => 'Clear';

  @override
  String selectedCount(int count) {
    return '$count selected';
  }

  @override
  String approveSelected(int count) {
    return 'Approve ($count)';
  }

  @override
  String rejectSelected(int count) {
    return 'Reject ($count)';
  }

  @override
  String rejectSelectedTitle(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Reject $count requests',
      one: 'Reject 1 request',
    );
    return '$_temp0';
  }

  @override
  String bulkDecided(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count requests decided.',
      one: '1 request decided.',
    );
    return '$_temp0';
  }

  @override
  String bulkPartlyDecided(int done, int failed, String reason) {
    return '$done decided, $failed not. $reason';
  }

  @override
  String get noAttendanceToReview =>
      'No check-ins waiting. New check-ins and attendance requests appear here.';

  @override
  String get noLeaveToReview => 'No leave requests waiting.';

  @override
  String get noMaterialsToReview => 'No material requests waiting.';

  @override
  String get noIncidentsToReview => 'No open safety reports.';

  @override
  String get teamOnLeave => 'On leave';

  @override
  String get teamOff => 'Off today';

  @override
  String get teamWeeklyOff => 'Weekly off';

  @override
  String teamHoliday(String name) {
    return 'Holiday: $name';
  }

  @override
  String get markAttendance => 'Mark attendance';

  @override
  String get correctAttendance => 'Correct';

  @override
  String markAttendanceFor(String name) {
    return 'Mark attendance for $name';
  }

  @override
  String correctAttendanceFor(String name) {
    return 'Correct attendance for $name';
  }

  @override
  String get teamMarkIntro =>
      'For someone who can\'t mark it from their own phone. Another manager approves it.';

  @override
  String get teamMarkReasonHint =>
      'Why you are marking it, e.g. phone not working';

  @override
  String get teamCorrectReasonHint =>
      'What was wrong, e.g. forgot to check out';

  @override
  String get teamMarkSent => 'Saved. It goes to another manager for approval.';

  @override
  String get legendHoliday => 'Holiday';

  @override
  String get legendWeeklyOff => 'Weekly off';

  @override
  String get channelReminders => 'Attendance reminders';

  @override
  String get channelRemindersDescription => 'Check-in and check-out reminders';

  @override
  String get channelAlerts => 'Approvals and updates';

  @override
  String get channelAlertsDescription =>
      'New approvals, leave decisions and announcements';

  @override
  String get removeAnnouncementTitle => 'Remove this announcement?';

  @override
  String get removeAnnouncementBody =>
      'It is removed for everyone it was sent to.';

  @override
  String get announcementRemoved => 'Announcement removed.';

  @override
  String get audienceMyTeam => 'My team';

  @override
  String get announcementsHintTeamLeader =>
      'Notices, and announcements to your team';

  @override
  String get roleRoot => 'Root (full access)';

  @override
  String get roleAdmin => 'Administrator';

  @override
  String get roleManager => 'Manager';

  @override
  String get roleEmployee => 'Employee';

  @override
  String get rolePending => 'Waiting for approval';

  @override
  String get currentPasswordWrong => 'The current password is wrong.';

  @override
  String get noEmployeeTitle => 'Account not linked to an employee';

  @override
  String get noEmployeeBody =>
      'Attendance, leave and team tabs need an employee record. Ask HR to link your account.';

  @override
  String get joinButton => 'First time? Join Ray Site';

  @override
  String get joinTitle => 'Join Ray Site';

  @override
  String get joinLoginIntro =>
      'Enter the joining email and password that HR gave you.';

  @override
  String get joinEmail => 'Joining email';

  @override
  String get joinPassword => 'Joining password';

  @override
  String get joinContinue => 'Continue';

  @override
  String get joinWhoTitle => 'Who are you?';

  @override
  String get joinWhoIntro => 'Search for your name as HR entered it.';

  @override
  String get joinSearchLabel => 'Your name';

  @override
  String get joinSearchMin => 'Type at least 3 letters of your name.';

  @override
  String get joinNoMatch =>
      'Nobody found with that name. Check the spelling or ask HR.';

  @override
  String joinPhoneEnding(String digits) {
    return 'Phone ••••$digits';
  }

  @override
  String get joinNoPhone => 'No phone on record';

  @override
  String get joinIsThisYou => 'Is this you?';

  @override
  String get joinYesThisIsMe => 'Yes, this is me';

  @override
  String get joinSetLoginTitle => 'Set your login';

  @override
  String get joinSetLoginIntro =>
      'You will sign in to Ray Site with this email and password.';

  @override
  String get joinYourEmail => 'Your email';

  @override
  String get joinNotYou => 'Not you?';

  @override
  String get joinSubmit => 'Send for approval';

  @override
  String get joinWaitingTitle => 'Waiting for approval';

  @override
  String joinWaitingBody(String name) {
    return 'Your team leader $name needs to confirm it\'s you. You can sign in once they approve.';
  }

  @override
  String get joinWaitingBodyNoName =>
      'Your team leader needs to confirm it\'s you. You can sign in once they approve.';

  @override
  String get joinCheckNow => 'Check now';

  @override
  String get joinStillWaiting =>
      'Not approved yet. Check again a little later.';

  @override
  String get joinNotApproved => 'Not approved; ask your team leader.';

  @override
  String get joinUseAnotherAccount => 'Sign in with another account';

  @override
  String get joinSessionEnded =>
      'Your joining time ran out. Enter the joining login again.';

  @override
  String get errPhoneLoginDisabled =>
      'Phone sign-in is turned off. Sign in with your email and password.';

  @override
  String get errJoinInvalid =>
      'Wrong joining email or password. Ask HR for the joining login.';

  @override
  String get errJoiningDisabled => 'Joining is closed right now. Ask HR.';

  @override
  String get errEmailInUse => 'This email is already used.';

  @override
  String get errDeviceInUse => 'This phone is already used by another account.';

  @override
  String get errDeviceLocked =>
      'This account is locked to another phone. Ask your team leader to reset it.';

  @override
  String get errAccountPending =>
      'Your team leader has not approved your account yet.';

  @override
  String get tabNewJoiners => 'New joiners';

  @override
  String get noNewJoiners => 'No new joiners waiting.';

  @override
  String joinerRequestedOn(String date) {
    return 'Asked on $date';
  }

  @override
  String get joinerApproved => 'Approved. They can sign in now.';

  @override
  String get joinerRejected => 'Joining request rejected.';

  @override
  String get rejectJoiner => 'Reject joiner';

  @override
  String get resetPhone => 'Reset phone';

  @override
  String resetPhoneTitle(String name) {
    return 'Reset phone for $name?';
  }

  @override
  String get resetPhoneBody =>
      'Their account will work on the next phone they sign in on. Do this only when they have a new phone.';

  @override
  String resetPhoneDone(String name) {
    return 'Phone reset for $name. They can sign in on their new phone.';
  }

  @override
  String get errEmployeeNotFound =>
      'This person is not on the list any more. Search again or ask HR.';

  @override
  String get errPasswordLength => 'Use a password of 8 to 128 characters.';

  @override
  String get errEmailNotAllowed => 'Use your own email, not the joining email.';

  @override
  String get errDeviceIdInvalid =>
      'This phone could not be identified. Close the app, open it again and try again.';

  @override
  String get errAlreadyClaimed =>
      'Someone has already joined with this name. Ask your team leader.';

  @override
  String get errClaimDecided => 'Someone has already dealt with this joiner.';

  @override
  String get errInvalidReason => 'Check the reason and try again.';

  @override
  String get shareErrorLog => 'Share error log';

  @override
  String get shareErrorLogHint =>
      'Send this to support if the app misbehaves. It holds only app errors.';

  @override
  String get errorLogEmpty => 'No errors recorded on this phone.';

  @override
  String joinReportsTo(String name) {
    return 'Reports to $name';
  }

  @override
  String get errDayAlreadyRecorded =>
      'This day is already recorded. Ask your team leader to correct it.';

  @override
  String get errPayrollLocked =>
      'Payroll for this month is approved. Ask HR to change it.';

  @override
  String get appUpdateTitle => 'Update available';

  @override
  String appUpdateReady(String version) {
    return 'Version $version of Ray Site is ready.';
  }

  @override
  String get appUpdateNow => 'Update';

  @override
  String get appUpdateLater => 'Later';

  @override
  String appUpdateDownloading(int percent) {
    return 'Downloading the update… $percent%';
  }

  @override
  String get appUpdateFailed =>
      'Could not download the update. Please try again.';

  @override
  String get appUpdateAllowInstall =>
      'Allow Ray Site to install apps, then tap Update again.';

  @override
  String get tsAddWork => 'Add work';

  @override
  String get tsWorkLabel => 'Work';

  @override
  String get tsWorkLabelOptional => 'Work (optional)';

  @override
  String get tsWorkLabelHint => 'e.g. Site survey, drawings, office work';

  @override
  String get tsWorkLabelRequired => 'Say what you worked on';

  @override
  String get tsNoProject => 'No project';

  @override
  String get privacyPolicy => 'Privacy policy';

  @override
  String get termsOfUse => 'Terms of use';

  @override
  String get support => 'Support';

  @override
  String get couldNotOpenPage =>
      'Could not open the page. Check that a browser is installed.';

  @override
  String get deleteAccount => 'Delete my account';

  @override
  String get deleteAccountHint => 'Ask for your account to be deleted';

  @override
  String get deleteAccountIntro =>
      'Send a request to delete your Ray Site and RayERP account. Your account keeps working until the request is carried out, and you can cancel it until then. This cannot be undone afterwards.';

  @override
  String get deleteAccountErased =>
      'Deleted: your login email, login phone number and password, the link to this phone, and its notification token. Send any attendance still waiting on this phone first.';

  @override
  String get deleteAccountKept =>
      'Kept as long as the law or payroll requires: employment, pay, attendance, leave, timesheet and site records.';

  @override
  String get deleteAccountMore => 'Read more about account deletion';

  @override
  String get deleteAccountPassword => 'Your password, to confirm';

  @override
  String get deleteAccountWrongPassword => 'The password is wrong.';

  @override
  String get deleteAccountSend => 'Send deletion request';

  @override
  String get deleteAccountSent => 'Your deletion request was sent.';

  @override
  String deleteAccountPending(String date) {
    return 'You asked for your account to be deleted on $date. We will email you when it is done.';
  }

  @override
  String get deleteAccountWithdraw => 'Cancel my request';

  @override
  String get deleteAccountWithdrawn => 'Your deletion request was cancelled.';

  @override
  String get photoGallery => 'Photo gallery';

  @override
  String get photoGalleryHint => 'Attendance photos of the last 7 days';

  @override
  String photoGalleryNote(int days) {
    return 'Photos are kept for $days days, then deleted.';
  }

  @override
  String photoGalleryEmpty(int days) {
    return 'No attendance photos in the last $days days.';
  }

  @override
  String get myPhotos => 'My photos';

  @override
  String get teamPhotos => 'Team photos';

  @override
  String get selectPhotos => 'Select';

  @override
  String photosSelected(int count) {
    return '$count selected';
  }

  @override
  String photoSelectLimit(int count) {
    return 'Select up to $count photos at a time.';
  }

  @override
  String get viewTogether => 'View together';

  @override
  String get sharePhotos => 'Share';

  @override
  String get preparingPhotos => 'Preparing photos...';

  @override
  String get sitePhoto => 'Site photo';

  @override
  String photosCount(int count) {
    return 'Photos ($count)';
  }

  @override
  String addSitePhotos(int count, int max) {
    return 'Add site photos ($count/$max)';
  }
}
