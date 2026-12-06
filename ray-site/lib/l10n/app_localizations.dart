import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/intl.dart' as intl;

import 'app_localizations_en.dart';
import 'app_localizations_gu.dart';
import 'app_localizations_hi.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'l10n/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale)
    : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations)!;
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegate, GlobalCupertinoLocalizations.delegate,
  /// and GlobalWidgetsLocalizations.delegate.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
        delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[
    Locale('en'),
    Locale('gu'),
    Locale('hi'),
  ];

  /// No description provided for @appTitle.
  ///
  /// In en, this message translates to:
  /// **'Ray Site'**
  String get appTitle;

  /// No description provided for @retry.
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get retry;

  /// No description provided for @cancel.
  ///
  /// In en, this message translates to:
  /// **'Cancel'**
  String get cancel;

  /// No description provided for @close.
  ///
  /// In en, this message translates to:
  /// **'Close'**
  String get close;

  /// No description provided for @done.
  ///
  /// In en, this message translates to:
  /// **'Done'**
  String get done;

  /// No description provided for @remove.
  ///
  /// In en, this message translates to:
  /// **'Remove'**
  String get remove;

  /// No description provided for @required.
  ///
  /// In en, this message translates to:
  /// **'Required'**
  String get required;

  /// No description provided for @openSettings.
  ///
  /// In en, this message translates to:
  /// **'Open settings'**
  String get openSettings;

  /// No description provided for @somethingWentWrong.
  ///
  /// In en, this message translates to:
  /// **'Something went wrong: {error}'**
  String somethingWentWrong(String error);

  /// No description provided for @serverTimeout.
  ///
  /// In en, this message translates to:
  /// **'The server took too long to respond. Check your connection and try again.'**
  String get serverTimeout;

  /// No description provided for @serverUnreachable.
  ///
  /// In en, this message translates to:
  /// **'Cannot reach the RayERP server. Check your internet connection.'**
  String get serverUnreachable;

  /// No description provided for @loginSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Sign in with your RayERP account to mark attendance.'**
  String get loginSubtitle;

  /// No description provided for @email.
  ///
  /// In en, this message translates to:
  /// **'Email'**
  String get email;

  /// No description provided for @password.
  ///
  /// In en, this message translates to:
  /// **'Password'**
  String get password;

  /// No description provided for @showPassword.
  ///
  /// In en, this message translates to:
  /// **'Show password'**
  String get showPassword;

  /// No description provided for @hidePassword.
  ///
  /// In en, this message translates to:
  /// **'Hide password'**
  String get hidePassword;

  /// No description provided for @signIn.
  ///
  /// In en, this message translates to:
  /// **'Sign in'**
  String get signIn;

  /// No description provided for @enterEmail.
  ///
  /// In en, this message translates to:
  /// **'Enter your email'**
  String get enterEmail;

  /// No description provided for @enterValidEmail.
  ///
  /// In en, this message translates to:
  /// **'Enter a valid email'**
  String get enterValidEmail;

  /// No description provided for @enterPassword.
  ///
  /// In en, this message translates to:
  /// **'Enter your password'**
  String get enterPassword;

  /// No description provided for @tabToday.
  ///
  /// In en, this message translates to:
  /// **'Today'**
  String get tabToday;

  /// No description provided for @tabHistory.
  ///
  /// In en, this message translates to:
  /// **'History'**
  String get tabHistory;

  /// No description provided for @tabLeave.
  ///
  /// In en, this message translates to:
  /// **'Leave'**
  String get tabLeave;

  /// No description provided for @tabTeam.
  ///
  /// In en, this message translates to:
  /// **'Team'**
  String get tabTeam;

  /// No description provided for @tabApprovals.
  ///
  /// In en, this message translates to:
  /// **'Approvals'**
  String get tabApprovals;

  /// No description provided for @account.
  ///
  /// In en, this message translates to:
  /// **'Account'**
  String get account;

  /// No description provided for @profileAndSettings.
  ///
  /// In en, this message translates to:
  /// **'Profile & settings'**
  String get profileAndSettings;

  /// No description provided for @signOut.
  ///
  /// In en, this message translates to:
  /// **'Sign out'**
  String get signOut;

  /// No description provided for @signedOutLocally.
  ///
  /// In en, this message translates to:
  /// **'Signed out on this phone. The server session will expire on its own.'**
  String get signedOutLocally;

  /// No description provided for @unsyncedTitle.
  ///
  /// In en, this message translates to:
  /// **'Entries not synced yet'**
  String get unsyncedTitle;

  /// No description provided for @unsyncedBody.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 attendance entry hasn\'t synced yet.} other{{count} attendance entries haven\'t synced yet.}} It stays saved on this phone and syncs when you sign in again.'**
  String unsyncedBody(int count);

  /// No description provided for @goodMorning.
  ///
  /// In en, this message translates to:
  /// **'Good morning, {name}'**
  String goodMorning(String name);

  /// No description provided for @goodAfternoon.
  ///
  /// In en, this message translates to:
  /// **'Good afternoon, {name}'**
  String goodAfternoon(String name);

  /// No description provided for @goodEvening.
  ///
  /// In en, this message translates to:
  /// **'Good evening, {name}'**
  String goodEvening(String name);

  /// No description provided for @notCheckedIn.
  ///
  /// In en, this message translates to:
  /// **'You haven\'t checked in today.'**
  String get notCheckedIn;

  /// No description provided for @checkIn.
  ///
  /// In en, this message translates to:
  /// **'Check in'**
  String get checkIn;

  /// No description provided for @checkOut.
  ///
  /// In en, this message translates to:
  /// **'Check out'**
  String get checkOut;

  /// No description provided for @checkedInAt.
  ///
  /// In en, this message translates to:
  /// **'Checked in at {time}'**
  String checkedInAt(String time);

  /// No description provided for @checkedInOfflineAt.
  ///
  /// In en, this message translates to:
  /// **'Checked in at {time} (offline, waiting to sync)'**
  String checkedInOfflineAt(String time);

  /// No description provided for @doneForToday.
  ///
  /// In en, this message translates to:
  /// **'Done for today'**
  String get doneForToday;

  /// No description provided for @doneForTodayOffline.
  ///
  /// In en, this message translates to:
  /// **'Done for today (offline, waiting to sync)'**
  String get doneForTodayOffline;

  /// No description provided for @privacyNote.
  ///
  /// In en, this message translates to:
  /// **'Your location and the stamped photo are saved with your attendance for your approver. You can also share the photo to your site WhatsApp group.'**
  String get privacyNote;

  /// No description provided for @addPhotoProof.
  ///
  /// In en, this message translates to:
  /// **'Add photo proof'**
  String get addPhotoProof;

  /// No description provided for @photoProofHint.
  ///
  /// In en, this message translates to:
  /// **'The photo is stamped with time and location and sent with your attendance.'**
  String get photoProofHint;

  /// No description provided for @photoOfSite.
  ///
  /// In en, this message translates to:
  /// **'Photo of site'**
  String get photoOfSite;

  /// No description provided for @selfie.
  ///
  /// In en, this message translates to:
  /// **'Selfie'**
  String get selfie;

  /// No description provided for @photoRequired.
  ///
  /// In en, this message translates to:
  /// **'A photo is required to mark attendance.'**
  String get photoRequired;

  /// No description provided for @stepGps.
  ///
  /// In en, this message translates to:
  /// **'Getting a precise GPS fix...'**
  String get stepGps;

  /// No description provided for @stepCamera.
  ///
  /// In en, this message translates to:
  /// **'Opening camera...'**
  String get stepCamera;

  /// No description provided for @stepCheckingIn.
  ///
  /// In en, this message translates to:
  /// **'Checking in...'**
  String get stepCheckingIn;

  /// No description provided for @stepCheckingOut.
  ///
  /// In en, this message translates to:
  /// **'Checking out...'**
  String get stepCheckingOut;

  /// No description provided for @stepStamping.
  ///
  /// In en, this message translates to:
  /// **'Stamping photo...'**
  String get stepStamping;

  /// No description provided for @stepSubmitting.
  ///
  /// In en, this message translates to:
  /// **'Submitting...'**
  String get stepSubmitting;

  /// No description provided for @locationNeeded.
  ///
  /// In en, this message translates to:
  /// **'Location needed'**
  String get locationNeeded;

  /// No description provided for @savedOffline.
  ///
  /// In en, this message translates to:
  /// **'No connection. Saved on this phone; it will sync automatically.'**
  String get savedOffline;

  /// No description provided for @pendingSync.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 entry waiting to sync} other{{count} entries waiting to sync}}'**
  String pendingSync(int count);

  /// No description provided for @syncNow.
  ///
  /// In en, this message translates to:
  /// **'Sync now'**
  String get syncNow;

  /// No description provided for @syncedCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{Synced 1 offline entry.} other{Synced {count} offline entries.}}'**
  String syncedCount(int count);

  /// No description provided for @syncRejected.
  ///
  /// In en, this message translates to:
  /// **'Not accepted by the server: {message}'**
  String syncRejected(String message);

  /// No description provided for @pendingPhotos.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 photo waiting to upload} other{{count} photos waiting to upload}}'**
  String pendingPhotos(int count);

  /// No description provided for @sharePromptAttendance.
  ///
  /// In en, this message translates to:
  /// **'This photo is sent with your attendance for approval. You can also share it to your site WhatsApp group.'**
  String get sharePromptAttendance;

  /// No description provided for @checkInPhoto.
  ///
  /// In en, this message translates to:
  /// **'Check-in photo'**
  String get checkInPhoto;

  /// No description provided for @checkOutPhoto.
  ///
  /// In en, this message translates to:
  /// **'Check-out photo'**
  String get checkOutPhoto;

  /// No description provided for @distanceFromSite.
  ///
  /// In en, this message translates to:
  /// **'{meters} m from the work location'**
  String distanceFromSite(int meters);

  /// No description provided for @outsideSiteArea.
  ///
  /// In en, this message translates to:
  /// **'Outside the work location area ({meters} m away)'**
  String outsideSiteArea(int meters);

  /// No description provided for @locGpsOff.
  ///
  /// In en, this message translates to:
  /// **'Turn on location (GPS) to mark attendance.'**
  String get locGpsOff;

  /// No description provided for @locBlocked.
  ///
  /// In en, this message translates to:
  /// **'Location access is blocked for Ray Site. Allow it in app settings to mark attendance.'**
  String get locBlocked;

  /// No description provided for @locPermissionNeeded.
  ///
  /// In en, this message translates to:
  /// **'Location permission is needed to mark attendance.'**
  String get locPermissionNeeded;

  /// No description provided for @locPreciseNeeded.
  ///
  /// In en, this message translates to:
  /// **'Ray Site needs your precise location. Turn on \"Use precise location\" for Ray Site in settings.'**
  String get locPreciseNeeded;

  /// No description provided for @locNoFix.
  ///
  /// In en, this message translates to:
  /// **'Could not get a GPS fix. Move to an open area and try again.'**
  String get locNoFix;

  /// No description provided for @locUnverified.
  ///
  /// In en, this message translates to:
  /// **'Could not confirm how precise your location is. Move to an open area and try again.'**
  String get locUnverified;

  /// No description provided for @locTooCoarse.
  ///
  /// In en, this message translates to:
  /// **'Your location is only accurate to about {meters} m (needs {max} m or better). Move outdoors or near a window and try again.'**
  String locTooCoarse(int meters, int max);

  /// No description provided for @checkedInTitle.
  ///
  /// In en, this message translates to:
  /// **'Checked in'**
  String get checkedInTitle;

  /// No description provided for @checkedOutTitle.
  ///
  /// In en, this message translates to:
  /// **'Checked out'**
  String get checkedOutTitle;

  /// No description provided for @reportSubmittedTitle.
  ///
  /// In en, this message translates to:
  /// **'Report submitted'**
  String get reportSubmittedTitle;

  /// No description provided for @sharePrompt.
  ///
  /// In en, this message translates to:
  /// **'Send this photo to your site WhatsApp group. It is not uploaded anywhere else.'**
  String get sharePrompt;

  /// No description provided for @shareToWhatsApp.
  ///
  /// In en, this message translates to:
  /// **'Share to WhatsApp'**
  String get shareToWhatsApp;

  /// No description provided for @couldNotShare.
  ///
  /// In en, this message translates to:
  /// **'Could not open sharing: {error}'**
  String couldNotShare(String error);

  /// No description provided for @statusPresent.
  ///
  /// In en, this message translates to:
  /// **'Present'**
  String get statusPresent;

  /// No description provided for @statusLate.
  ///
  /// In en, this message translates to:
  /// **'Late'**
  String get statusLate;

  /// No description provided for @statusHalfDay.
  ///
  /// In en, this message translates to:
  /// **'Half day'**
  String get statusHalfDay;

  /// No description provided for @statusAbsent.
  ///
  /// In en, this message translates to:
  /// **'Absent'**
  String get statusAbsent;

  /// No description provided for @approvalPending.
  ///
  /// In en, this message translates to:
  /// **'Pending approval'**
  String get approvalPending;

  /// No description provided for @approvalApproved.
  ///
  /// In en, this message translates to:
  /// **'Approved'**
  String get approvalApproved;

  /// No description provided for @approvalRejected.
  ///
  /// In en, this message translates to:
  /// **'Rejected'**
  String get approvalRejected;

  /// No description provided for @locationIn.
  ///
  /// In en, this message translates to:
  /// **'In'**
  String get locationIn;

  /// No description provided for @locationOut.
  ///
  /// In en, this message translates to:
  /// **'Out'**
  String get locationOut;

  /// No description provided for @mockLocation.
  ///
  /// In en, this message translates to:
  /// **'Device reported a mock location'**
  String get mockLocation;

  /// No description provided for @openInMaps.
  ///
  /// In en, this message translates to:
  /// **'Open in maps'**
  String get openInMaps;

  /// No description provided for @noMapsApp.
  ///
  /// In en, this message translates to:
  /// **'No maps app or browser available to open this location.'**
  String get noMapsApp;

  /// No description provided for @couldNotOpenMaps.
  ///
  /// In en, this message translates to:
  /// **'Could not open maps: {error}'**
  String couldNotOpenMaps(String error);

  /// No description provided for @noteLabel.
  ///
  /// In en, this message translates to:
  /// **'Note: {note}'**
  String noteLabel(String note);

  /// No description provided for @rejectedReason.
  ///
  /// In en, this message translates to:
  /// **'Rejected: {reason}'**
  String rejectedReason(String reason);

  /// No description provided for @recordedOffline.
  ///
  /// In en, this message translates to:
  /// **'Recorded offline'**
  String get recordedOffline;

  /// No description provided for @overtimeShort.
  ///
  /// In en, this message translates to:
  /// **'+{duration} overtime'**
  String overtimeShort(String duration);

  /// No description provided for @previousMonth.
  ///
  /// In en, this message translates to:
  /// **'Previous month'**
  String get previousMonth;

  /// No description provided for @nextMonth.
  ///
  /// In en, this message translates to:
  /// **'Next month'**
  String get nextMonth;

  /// No description provided for @listView.
  ///
  /// In en, this message translates to:
  /// **'List'**
  String get listView;

  /// No description provided for @calendarView.
  ///
  /// In en, this message translates to:
  /// **'Calendar'**
  String get calendarView;

  /// No description provided for @noAttendanceIn.
  ///
  /// In en, this message translates to:
  /// **'No attendance recorded in {month}.'**
  String noAttendanceIn(String month);

  /// No description provided for @noAttendanceOn.
  ///
  /// In en, this message translates to:
  /// **'No attendance on {day}.'**
  String noAttendanceOn(String day);

  /// No description provided for @request.
  ///
  /// In en, this message translates to:
  /// **'Request'**
  String get request;

  /// No description provided for @requestSent.
  ///
  /// In en, this message translates to:
  /// **'Request sent for approval.'**
  String get requestSent;

  /// No description provided for @summaryPresent.
  ///
  /// In en, this message translates to:
  /// **'Present days'**
  String get summaryPresent;

  /// No description provided for @summaryLate.
  ///
  /// In en, this message translates to:
  /// **'Late'**
  String get summaryLate;

  /// No description provided for @summaryHalfDays.
  ///
  /// In en, this message translates to:
  /// **'Half days'**
  String get summaryHalfDays;

  /// No description provided for @summaryTotalHours.
  ///
  /// In en, this message translates to:
  /// **'Total hours'**
  String get summaryTotalHours;

  /// No description provided for @summaryOvertime.
  ///
  /// In en, this message translates to:
  /// **'Overtime'**
  String get summaryOvertime;

  /// No description provided for @summaryPending.
  ///
  /// In en, this message translates to:
  /// **'Pending'**
  String get summaryPending;

  /// No description provided for @exportMonth.
  ///
  /// In en, this message translates to:
  /// **'Share month report'**
  String get exportMonth;

  /// No description provided for @exportPdf.
  ///
  /// In en, this message translates to:
  /// **'PDF report'**
  String get exportPdf;

  /// No description provided for @exportCsv.
  ///
  /// In en, this message translates to:
  /// **'CSV (Excel / Sheets)'**
  String get exportCsv;

  /// No description provided for @exportNothing.
  ///
  /// In en, this message translates to:
  /// **'Nothing to export for this month.'**
  String get exportNothing;

  /// No description provided for @legendLeave.
  ///
  /// In en, this message translates to:
  /// **'Leave'**
  String get legendLeave;

  /// No description provided for @requestTitle.
  ///
  /// In en, this message translates to:
  /// **'Request attendance'**
  String get requestTitle;

  /// No description provided for @requestIntro.
  ///
  /// In en, this message translates to:
  /// **'For a day you could not check in from the app. Your manager reviews every request.'**
  String get requestIntro;

  /// No description provided for @date.
  ///
  /// In en, this message translates to:
  /// **'Date'**
  String get date;

  /// No description provided for @checkInTime.
  ///
  /// In en, this message translates to:
  /// **'Check-in time'**
  String get checkInTime;

  /// No description provided for @checkOutTime.
  ///
  /// In en, this message translates to:
  /// **'Check-out time'**
  String get checkOutTime;

  /// No description provided for @notIncluded.
  ///
  /// In en, this message translates to:
  /// **'Not included'**
  String get notIncluded;

  /// No description provided for @changeCheckOutTime.
  ///
  /// In en, this message translates to:
  /// **'Change check-out time'**
  String get changeCheckOutTime;

  /// No description provided for @status.
  ///
  /// In en, this message translates to:
  /// **'Status'**
  String get status;

  /// No description provided for @reason.
  ///
  /// In en, this message translates to:
  /// **'Reason'**
  String get reason;

  /// No description provided for @requestReasonHint.
  ///
  /// In en, this message translates to:
  /// **'Why attendance was not marked in the app'**
  String get requestReasonHint;

  /// No description provided for @requestReasonTooShort.
  ///
  /// In en, this message translates to:
  /// **'Give a short reason for your manager'**
  String get requestReasonTooShort;

  /// No description provided for @checkOutAfterCheckIn.
  ///
  /// In en, this message translates to:
  /// **'Check-out must be after check-in.'**
  String get checkOutAfterCheckIn;

  /// No description provided for @sendForApproval.
  ///
  /// In en, this message translates to:
  /// **'Send for approval'**
  String get sendForApproval;

  /// No description provided for @pendingCount.
  ///
  /// In en, this message translates to:
  /// **'{count} pending'**
  String pendingCount(int count);

  /// No description provided for @nothingToReview.
  ///
  /// In en, this message translates to:
  /// **'Nothing to review. New check-ins and requests appear here.'**
  String get nothingToReview;

  /// No description provided for @loadMore.
  ///
  /// In en, this message translates to:
  /// **'Load more'**
  String get loadMore;

  /// No description provided for @reject.
  ///
  /// In en, this message translates to:
  /// **'Reject'**
  String get reject;

  /// No description provided for @approve.
  ///
  /// In en, this message translates to:
  /// **'Approve'**
  String get approve;

  /// No description provided for @rejectTitle.
  ///
  /// In en, this message translates to:
  /// **'Reject attendance'**
  String get rejectTitle;

  /// No description provided for @shownToEmployee.
  ///
  /// In en, this message translates to:
  /// **'Shown to the employee'**
  String get shownToEmployee;

  /// No description provided for @attendanceApproved.
  ///
  /// In en, this message translates to:
  /// **'Attendance approved.'**
  String get attendanceApproved;

  /// No description provided for @attendanceRejected.
  ///
  /// In en, this message translates to:
  /// **'Attendance rejected.'**
  String get attendanceRejected;

  /// No description provided for @noLocationManual.
  ///
  /// In en, this message translates to:
  /// **'No location: submitted as a manual request'**
  String get noLocationManual;

  /// No description provided for @employeeFallback.
  ///
  /// In en, this message translates to:
  /// **'Employee'**
  String get employeeFallback;

  /// No description provided for @leaveTypeSick.
  ///
  /// In en, this message translates to:
  /// **'Sick'**
  String get leaveTypeSick;

  /// No description provided for @leaveTypeVacation.
  ///
  /// In en, this message translates to:
  /// **'Vacation'**
  String get leaveTypeVacation;

  /// No description provided for @leaveTypePersonal.
  ///
  /// In en, this message translates to:
  /// **'Personal'**
  String get leaveTypePersonal;

  /// No description provided for @leaveTypeMaternity.
  ///
  /// In en, this message translates to:
  /// **'Maternity'**
  String get leaveTypeMaternity;

  /// No description provided for @leaveTypePaternity.
  ///
  /// In en, this message translates to:
  /// **'Paternity'**
  String get leaveTypePaternity;

  /// No description provided for @leaveTypeEmergency.
  ///
  /// In en, this message translates to:
  /// **'Emergency'**
  String get leaveTypeEmergency;

  /// No description provided for @myLeaves.
  ///
  /// In en, this message translates to:
  /// **'My leave requests'**
  String get myLeaves;

  /// No description provided for @noLeaves.
  ///
  /// In en, this message translates to:
  /// **'No leave requests yet.'**
  String get noLeaves;

  /// No description provided for @applyLeave.
  ///
  /// In en, this message translates to:
  /// **'Apply for leave'**
  String get applyLeave;

  /// No description provided for @leaveStatusPending.
  ///
  /// In en, this message translates to:
  /// **'Pending'**
  String get leaveStatusPending;

  /// No description provided for @leaveStatusApproved.
  ///
  /// In en, this message translates to:
  /// **'Approved'**
  String get leaveStatusApproved;

  /// No description provided for @leaveStatusRejected.
  ///
  /// In en, this message translates to:
  /// **'Rejected'**
  String get leaveStatusRejected;

  /// No description provided for @leaveStatusCancelled.
  ///
  /// In en, this message translates to:
  /// **'Cancelled'**
  String get leaveStatusCancelled;

  /// No description provided for @leaveDays.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 day} other{{count} days}}'**
  String leaveDays(int count);

  /// No description provided for @leaveType.
  ///
  /// In en, this message translates to:
  /// **'Leave type'**
  String get leaveType;

  /// No description provided for @leaveDates.
  ///
  /// In en, this message translates to:
  /// **'Dates'**
  String get leaveDates;

  /// No description provided for @leaveReasonHint.
  ///
  /// In en, this message translates to:
  /// **'Reason for leave'**
  String get leaveReasonHint;

  /// No description provided for @leaveSubmitted.
  ///
  /// In en, this message translates to:
  /// **'Leave request sent.'**
  String get leaveSubmitted;

  /// No description provided for @teamCheckedIn.
  ///
  /// In en, this message translates to:
  /// **'Checked in'**
  String get teamCheckedIn;

  /// No description provided for @teamLate.
  ///
  /// In en, this message translates to:
  /// **'Late'**
  String get teamLate;

  /// No description provided for @teamNotYet.
  ///
  /// In en, this message translates to:
  /// **'Not yet'**
  String get teamNotYet;

  /// No description provided for @teamOfTotal.
  ///
  /// In en, this message translates to:
  /// **'{present} of {total}'**
  String teamOfTotal(int present, int total);

  /// No description provided for @notCheckedInYet.
  ///
  /// In en, this message translates to:
  /// **'Not checked in yet'**
  String get notCheckedInYet;

  /// No description provided for @everyoneCheckedIn.
  ///
  /// In en, this message translates to:
  /// **'Everyone has checked in.'**
  String get everyoneCheckedIn;

  /// No description provided for @nobodyCheckedIn.
  ///
  /// In en, this message translates to:
  /// **'Nobody has checked in yet.'**
  String get nobodyCheckedIn;

  /// No description provided for @reportTitle.
  ///
  /// In en, this message translates to:
  /// **'Daily site report'**
  String get reportTitle;

  /// No description provided for @project.
  ///
  /// In en, this message translates to:
  /// **'Project'**
  String get project;

  /// No description provided for @noProjects.
  ///
  /// In en, this message translates to:
  /// **'You are not on any project yet. Ask your manager to add you.'**
  String get noProjects;

  /// No description provided for @reportDate.
  ///
  /// In en, this message translates to:
  /// **'Report date'**
  String get reportDate;

  /// No description provided for @activities.
  ///
  /// In en, this message translates to:
  /// **'Work done'**
  String get activities;

  /// No description provided for @addActivity.
  ///
  /// In en, this message translates to:
  /// **'Add work item'**
  String get addActivity;

  /// No description provided for @activityDescription.
  ///
  /// In en, this message translates to:
  /// **'What was done'**
  String get activityDescription;

  /// No description provided for @category.
  ///
  /// In en, this message translates to:
  /// **'Category'**
  String get category;

  /// No description provided for @hours.
  ///
  /// In en, this message translates to:
  /// **'Hours'**
  String get hours;

  /// No description provided for @invalidHours.
  ///
  /// In en, this message translates to:
  /// **'Enter hours, e.g. 2.5'**
  String get invalidHours;

  /// No description provided for @catConstruction.
  ///
  /// In en, this message translates to:
  /// **'Construction'**
  String get catConstruction;

  /// No description provided for @catProcurement.
  ///
  /// In en, this message translates to:
  /// **'Procurement'**
  String get catProcurement;

  /// No description provided for @catDesign.
  ///
  /// In en, this message translates to:
  /// **'Design'**
  String get catDesign;

  /// No description provided for @catInspection.
  ///
  /// In en, this message translates to:
  /// **'Inspection'**
  String get catInspection;

  /// No description provided for @catAdministrative.
  ///
  /// In en, this message translates to:
  /// **'Administrative'**
  String get catAdministrative;

  /// No description provided for @catOther.
  ///
  /// In en, this message translates to:
  /// **'Other'**
  String get catOther;

  /// No description provided for @blockers.
  ///
  /// In en, this message translates to:
  /// **'Blockers'**
  String get blockers;

  /// No description provided for @addBlocker.
  ///
  /// In en, this message translates to:
  /// **'Add blocker'**
  String get addBlocker;

  /// No description provided for @blockerDescription.
  ///
  /// In en, this message translates to:
  /// **'What is blocking work'**
  String get blockerDescription;

  /// No description provided for @severity.
  ///
  /// In en, this message translates to:
  /// **'Severity'**
  String get severity;

  /// No description provided for @sevLow.
  ///
  /// In en, this message translates to:
  /// **'Low'**
  String get sevLow;

  /// No description provided for @sevMedium.
  ///
  /// In en, this message translates to:
  /// **'Medium'**
  String get sevMedium;

  /// No description provided for @sevHigh.
  ///
  /// In en, this message translates to:
  /// **'High'**
  String get sevHigh;

  /// No description provided for @sevCritical.
  ///
  /// In en, this message translates to:
  /// **'Critical'**
  String get sevCritical;

  /// No description provided for @nextSteps.
  ///
  /// In en, this message translates to:
  /// **'Next steps (one per line)'**
  String get nextSteps;

  /// No description provided for @notes.
  ///
  /// In en, this message translates to:
  /// **'Notes'**
  String get notes;

  /// No description provided for @addSitePhoto.
  ///
  /// In en, this message translates to:
  /// **'Add site photo'**
  String get addSitePhoto;

  /// No description provided for @sitePhotoAdded.
  ///
  /// In en, this message translates to:
  /// **'Site photo added'**
  String get sitePhotoAdded;

  /// No description provided for @submitReport.
  ///
  /// In en, this message translates to:
  /// **'Submit report'**
  String get submitReport;

  /// No description provided for @reportNeedsActivity.
  ///
  /// In en, this message translates to:
  /// **'Add at least one work item.'**
  String get reportNeedsActivity;

  /// No description provided for @reportSubmitted.
  ///
  /// In en, this message translates to:
  /// **'Report submitted.'**
  String get reportSubmitted;

  /// No description provided for @employeeCode.
  ///
  /// In en, this message translates to:
  /// **'Employee ID'**
  String get employeeCode;

  /// No description provided for @role.
  ///
  /// In en, this message translates to:
  /// **'Role'**
  String get role;

  /// No description provided for @changePassword.
  ///
  /// In en, this message translates to:
  /// **'Change password'**
  String get changePassword;

  /// No description provided for @currentPassword.
  ///
  /// In en, this message translates to:
  /// **'Current password'**
  String get currentPassword;

  /// No description provided for @newPassword.
  ///
  /// In en, this message translates to:
  /// **'New password'**
  String get newPassword;

  /// No description provided for @confirmPassword.
  ///
  /// In en, this message translates to:
  /// **'Confirm new password'**
  String get confirmPassword;

  /// No description provided for @passwordTooShort.
  ///
  /// In en, this message translates to:
  /// **'At least 6 characters'**
  String get passwordTooShort;

  /// No description provided for @passwordsDontMatch.
  ///
  /// In en, this message translates to:
  /// **'Passwords don\'t match'**
  String get passwordsDontMatch;

  /// No description provided for @passwordChanged.
  ///
  /// In en, this message translates to:
  /// **'Password changed.'**
  String get passwordChanged;

  /// No description provided for @updatePassword.
  ///
  /// In en, this message translates to:
  /// **'Update password'**
  String get updatePassword;

  /// No description provided for @reminders.
  ///
  /// In en, this message translates to:
  /// **'Reminders'**
  String get reminders;

  /// No description provided for @checkoutReminder.
  ///
  /// In en, this message translates to:
  /// **'Check-out reminder'**
  String get checkoutReminder;

  /// No description provided for @checkoutReminderHint.
  ///
  /// In en, this message translates to:
  /// **'If you\'re still checked in 9 hours after checking in'**
  String get checkoutReminderHint;

  /// No description provided for @checkinReminder.
  ///
  /// In en, this message translates to:
  /// **'Daily check-in reminder'**
  String get checkinReminder;

  /// No description provided for @checkinReminderHint.
  ///
  /// In en, this message translates to:
  /// **'At {time}, unless you\'ve already checked in'**
  String checkinReminderHint(String time);

  /// No description provided for @notificationsDenied.
  ///
  /// In en, this message translates to:
  /// **'Notifications are turned off for Ray Site. Turn them on in your phone settings.'**
  String get notificationsDenied;

  /// No description provided for @language.
  ///
  /// In en, this message translates to:
  /// **'Language'**
  String get language;

  /// No description provided for @languageSystem.
  ///
  /// In en, this message translates to:
  /// **'Phone language'**
  String get languageSystem;

  /// No description provided for @reminderCheckoutTitle.
  ///
  /// In en, this message translates to:
  /// **'Still checked in?'**
  String get reminderCheckoutTitle;

  /// No description provided for @reminderCheckoutBody.
  ///
  /// In en, this message translates to:
  /// **'You checked in 9 hours ago. Check out in Ray Site when you leave the site.'**
  String get reminderCheckoutBody;

  /// No description provided for @reminderCheckinTitle.
  ///
  /// In en, this message translates to:
  /// **'Check in to Ray Site'**
  String get reminderCheckinTitle;

  /// No description provided for @reminderCheckinBody.
  ///
  /// In en, this message translates to:
  /// **'Mark today\'s attendance when you reach the site.'**
  String get reminderCheckinBody;

  /// No description provided for @wordPending.
  ///
  /// In en, this message translates to:
  /// **'Pending'**
  String get wordPending;

  /// No description provided for @wordApproved.
  ///
  /// In en, this message translates to:
  /// **'Approved'**
  String get wordApproved;

  /// No description provided for @wordRejected.
  ///
  /// In en, this message translates to:
  /// **'Rejected'**
  String get wordRejected;

  /// No description provided for @wordFulfilled.
  ///
  /// In en, this message translates to:
  /// **'Fulfilled'**
  String get wordFulfilled;

  /// No description provided for @wordOpen.
  ///
  /// In en, this message translates to:
  /// **'Open'**
  String get wordOpen;

  /// No description provided for @wordAcknowledged.
  ///
  /// In en, this message translates to:
  /// **'Acknowledged'**
  String get wordAcknowledged;

  /// No description provided for @wordResolved.
  ///
  /// In en, this message translates to:
  /// **'Resolved'**
  String get wordResolved;

  /// No description provided for @tierManagement.
  ///
  /// In en, this message translates to:
  /// **'Management'**
  String get tierManagement;

  /// No description provided for @tierTeamLeader.
  ///
  /// In en, this message translates to:
  /// **'Team leader'**
  String get tierTeamLeader;

  /// No description provided for @tierTeamMember.
  ///
  /// In en, this message translates to:
  /// **'Team member'**
  String get tierTeamMember;

  /// No description provided for @tierOffice.
  ///
  /// In en, this message translates to:
  /// **'Office'**
  String get tierOffice;

  /// No description provided for @tierNotSet.
  ///
  /// In en, this message translates to:
  /// **'Tier not set'**
  String get tierNotSet;

  /// No description provided for @tierLabel.
  ///
  /// In en, this message translates to:
  /// **'Tier'**
  String get tierLabel;

  /// No description provided for @reportsToLabel.
  ///
  /// In en, this message translates to:
  /// **'Reports to'**
  String get reportsToLabel;

  /// No description provided for @reportsTo.
  ///
  /// In en, this message translates to:
  /// **'Reports to {name}'**
  String reportsTo(String name);

  /// No description provided for @sectionSite.
  ///
  /// In en, this message translates to:
  /// **'Site work'**
  String get sectionSite;

  /// No description provided for @materialRequests.
  ///
  /// In en, this message translates to:
  /// **'Material requests'**
  String get materialRequests;

  /// No description provided for @materialRequestsHint.
  ///
  /// In en, this message translates to:
  /// **'Ask for materials or equipment for your site'**
  String get materialRequestsHint;

  /// No description provided for @safetyReports.
  ///
  /// In en, this message translates to:
  /// **'Safety reports'**
  String get safetyReports;

  /// No description provided for @safetyReportsHint.
  ///
  /// In en, this message translates to:
  /// **'Report hazards, near misses and injuries'**
  String get safetyReportsHint;

  /// No description provided for @announcements.
  ///
  /// In en, this message translates to:
  /// **'Announcements'**
  String get announcements;

  /// No description provided for @announcementsHint.
  ///
  /// In en, this message translates to:
  /// **'Notices from management'**
  String get announcementsHint;

  /// No description provided for @announcementsHintManagement.
  ///
  /// In en, this message translates to:
  /// **'Send notices to everyone or one team'**
  String get announcementsHintManagement;

  /// No description provided for @myLeave.
  ///
  /// In en, this message translates to:
  /// **'My leave'**
  String get myLeave;

  /// No description provided for @myLeaveHint.
  ///
  /// In en, this message translates to:
  /// **'Apply for leave and see your requests'**
  String get myLeaveHint;

  /// No description provided for @poweredBy.
  ///
  /// In en, this message translates to:
  /// **'Ray Site by Ray Infrastructures Pvt. Ltd.'**
  String get poweredBy;

  /// No description provided for @notifications.
  ///
  /// In en, this message translates to:
  /// **'Notifications'**
  String get notifications;

  /// No description provided for @markAllRead.
  ///
  /// In en, this message translates to:
  /// **'Mark all read'**
  String get markAllRead;

  /// No description provided for @noNotifications.
  ///
  /// In en, this message translates to:
  /// **'You\'re all caught up.'**
  String get noNotifications;

  /// No description provided for @audienceTeamOf.
  ///
  /// In en, this message translates to:
  /// **'Team {name}'**
  String audienceTeamOf(String name);

  /// No description provided for @audienceEveryone.
  ///
  /// In en, this message translates to:
  /// **'Everyone'**
  String get audienceEveryone;

  /// No description provided for @audienceOneTeam.
  ///
  /// In en, this message translates to:
  /// **'One team'**
  String get audienceOneTeam;

  /// No description provided for @newAnnouncement.
  ///
  /// In en, this message translates to:
  /// **'New announcement'**
  String get newAnnouncement;

  /// No description provided for @noAnnouncements.
  ///
  /// In en, this message translates to:
  /// **'No announcements yet.'**
  String get noAnnouncements;

  /// No description provided for @announcementSent.
  ///
  /// In en, this message translates to:
  /// **'Announcement sent.'**
  String get announcementSent;

  /// No description provided for @noTeamLeaders.
  ///
  /// In en, this message translates to:
  /// **'No team leaders yet. HR sets the tier in each employee profile.'**
  String get noTeamLeaders;

  /// No description provided for @teamLeader.
  ///
  /// In en, this message translates to:
  /// **'Team leader'**
  String get teamLeader;

  /// No description provided for @peopleCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 person} other{{count} people}}'**
  String peopleCount(int count);

  /// No description provided for @announcementTitle.
  ///
  /// In en, this message translates to:
  /// **'Title'**
  String get announcementTitle;

  /// No description provided for @announcementBody.
  ///
  /// In en, this message translates to:
  /// **'Message'**
  String get announcementBody;

  /// No description provided for @sendAnnouncement.
  ///
  /// In en, this message translates to:
  /// **'Send announcement'**
  String get sendAnnouncement;

  /// No description provided for @urgent.
  ///
  /// In en, this message translates to:
  /// **'Urgent'**
  String get urgent;

  /// No description provided for @urgentHint.
  ///
  /// In en, this message translates to:
  /// **'Work is stopped or will stop without it'**
  String get urgentHint;

  /// No description provided for @neededByOn.
  ///
  /// In en, this message translates to:
  /// **'Needed by {day}'**
  String neededByOn(String day);

  /// No description provided for @decidedBy.
  ///
  /// In en, this message translates to:
  /// **'Decided by {name}'**
  String decidedBy(String name);

  /// No description provided for @newRequest.
  ///
  /// In en, this message translates to:
  /// **'New request'**
  String get newRequest;

  /// No description provided for @noMaterialRequests.
  ///
  /// In en, this message translates to:
  /// **'No material requests yet.'**
  String get noMaterialRequests;

  /// No description provided for @rejectRequest.
  ///
  /// In en, this message translates to:
  /// **'Reject request'**
  String get rejectRequest;

  /// No description provided for @markFulfilled.
  ///
  /// In en, this message translates to:
  /// **'Mark fulfilled'**
  String get markFulfilled;

  /// No description provided for @requestSentToManagement.
  ///
  /// In en, this message translates to:
  /// **'Request sent to management.'**
  String get requestSentToManagement;

  /// No description provided for @materialsNeeded.
  ///
  /// In en, this message translates to:
  /// **'What do you need?'**
  String get materialsNeeded;

  /// No description provided for @itemName.
  ///
  /// In en, this message translates to:
  /// **'Item'**
  String get itemName;

  /// No description provided for @itemNameHint.
  ///
  /// In en, this message translates to:
  /// **'e.g. Cement (OPC 53)'**
  String get itemNameHint;

  /// No description provided for @quantity.
  ///
  /// In en, this message translates to:
  /// **'Quantity'**
  String get quantity;

  /// No description provided for @unit.
  ///
  /// In en, this message translates to:
  /// **'Unit'**
  String get unit;

  /// No description provided for @unitHint.
  ///
  /// In en, this message translates to:
  /// **'bags, pcs, m'**
  String get unitHint;

  /// No description provided for @addItem.
  ///
  /// In en, this message translates to:
  /// **'Add item'**
  String get addItem;

  /// No description provided for @projectOptional.
  ///
  /// In en, this message translates to:
  /// **'Project (optional)'**
  String get projectOptional;

  /// No description provided for @neededBy.
  ///
  /// In en, this message translates to:
  /// **'Needed by'**
  String get neededBy;

  /// No description provided for @notSet.
  ///
  /// In en, this message translates to:
  /// **'Not set'**
  String get notSet;

  /// No description provided for @sendRequest.
  ///
  /// In en, this message translates to:
  /// **'Send request'**
  String get sendRequest;

  /// No description provided for @incHazard.
  ///
  /// In en, this message translates to:
  /// **'Hazard'**
  String get incHazard;

  /// No description provided for @incNearMiss.
  ///
  /// In en, this message translates to:
  /// **'Near miss'**
  String get incNearMiss;

  /// No description provided for @incInjury.
  ///
  /// In en, this message translates to:
  /// **'Injury'**
  String get incInjury;

  /// No description provided for @incPropertyDamage.
  ///
  /// In en, this message translates to:
  /// **'Property damage'**
  String get incPropertyDamage;

  /// No description provided for @whereLabel.
  ///
  /// In en, this message translates to:
  /// **'Where'**
  String get whereLabel;

  /// No description provided for @whenLabel.
  ///
  /// In en, this message translates to:
  /// **'When'**
  String get whenLabel;

  /// No description provided for @acknowledgedBy.
  ///
  /// In en, this message translates to:
  /// **'Acknowledged by {name}'**
  String acknowledgedBy(String name);

  /// No description provided for @resolvedBy.
  ///
  /// In en, this message translates to:
  /// **'Resolved by {name}'**
  String resolvedBy(String name);

  /// No description provided for @reportIssue.
  ///
  /// In en, this message translates to:
  /// **'Report a safety issue'**
  String get reportIssue;

  /// No description provided for @noSafetyReports.
  ///
  /// In en, this message translates to:
  /// **'No safety reports. Stay safe!'**
  String get noSafetyReports;

  /// No description provided for @resolveIssue.
  ///
  /// In en, this message translates to:
  /// **'Resolve safety issue'**
  String get resolveIssue;

  /// No description provided for @whatWasDone.
  ///
  /// In en, this message translates to:
  /// **'What was done'**
  String get whatWasDone;

  /// No description provided for @resolve.
  ///
  /// In en, this message translates to:
  /// **'Resolve'**
  String get resolve;

  /// No description provided for @acknowledge.
  ///
  /// In en, this message translates to:
  /// **'Acknowledge'**
  String get acknowledge;

  /// No description provided for @whatHappened.
  ///
  /// In en, this message translates to:
  /// **'What happened?'**
  String get whatHappened;

  /// No description provided for @describeIssue.
  ///
  /// In en, this message translates to:
  /// **'Describe the issue'**
  String get describeIssue;

  /// No description provided for @describeIssueHint.
  ///
  /// In en, this message translates to:
  /// **'What, where exactly, and who is at risk'**
  String get describeIssueHint;

  /// No description provided for @addPhotoOptional.
  ///
  /// In en, this message translates to:
  /// **'Add a photo (optional)'**
  String get addPhotoOptional;

  /// No description provided for @photoSharedNotUploaded.
  ///
  /// In en, this message translates to:
  /// **'Stamped and shared by you on WhatsApp; never uploaded'**
  String get photoSharedNotUploaded;

  /// No description provided for @sendSafetyReport.
  ///
  /// In en, this message translates to:
  /// **'Send safety report'**
  String get sendSafetyReport;

  /// No description provided for @safetyReportSent.
  ///
  /// In en, this message translates to:
  /// **'Safety report sent'**
  String get safetyReportSent;

  /// No description provided for @tabAttendance.
  ///
  /// In en, this message translates to:
  /// **'Attendance'**
  String get tabAttendance;

  /// No description provided for @tabMaterials.
  ///
  /// In en, this message translates to:
  /// **'Materials'**
  String get tabMaterials;

  /// No description provided for @tabSafety.
  ///
  /// In en, this message translates to:
  /// **'Safety'**
  String get tabSafety;

  /// No description provided for @rejectLeave.
  ///
  /// In en, this message translates to:
  /// **'Reject leave'**
  String get rejectLeave;

  /// No description provided for @leaveApproved.
  ///
  /// In en, this message translates to:
  /// **'Leave approved.'**
  String get leaveApproved;

  /// No description provided for @leaveRejected.
  ///
  /// In en, this message translates to:
  /// **'Leave rejected.'**
  String get leaveRejected;

  /// No description provided for @tabDashboard.
  ///
  /// In en, this message translates to:
  /// **'Dashboard'**
  String get tabDashboard;

  /// No description provided for @tabTimesheet.
  ///
  /// In en, this message translates to:
  /// **'Timesheet'**
  String get tabTimesheet;

  /// No description provided for @tabSiteReports.
  ///
  /// In en, this message translates to:
  /// **'Site reports'**
  String get tabSiteReports;

  /// No description provided for @tabMore.
  ///
  /// In en, this message translates to:
  /// **'More'**
  String get tabMore;

  /// No description provided for @todayHeading.
  ///
  /// In en, this message translates to:
  /// **'Today'**
  String get todayHeading;

  /// No description provided for @presentOfTotal.
  ///
  /// In en, this message translates to:
  /// **'Present of {total}'**
  String presentOfTotal(int total);

  /// No description provided for @thisMonth.
  ///
  /// In en, this message translates to:
  /// **'This month'**
  String get thisMonth;

  /// No description provided for @lateDays.
  ///
  /// In en, this message translates to:
  /// **'Late days'**
  String get lateDays;

  /// No description provided for @waitingOnYou.
  ///
  /// In en, this message translates to:
  /// **'Waiting on you'**
  String get waitingOnYou;

  /// No description provided for @openApprovals.
  ///
  /// In en, this message translates to:
  /// **'Open approvals'**
  String get openApprovals;

  /// No description provided for @openSafetyIssues.
  ///
  /// In en, this message translates to:
  /// **'Open safety issues'**
  String get openSafetyIssues;

  /// No description provided for @presenceTrend.
  ///
  /// In en, this message translates to:
  /// **'People present each day'**
  String get presenceTrend;

  /// No description provided for @peakDay.
  ///
  /// In en, this message translates to:
  /// **'Peak: {count} on {day}'**
  String peakDay(int count, String day);

  /// No description provided for @noSiteReports.
  ///
  /// In en, this message translates to:
  /// **'No site reports from your team yet.'**
  String get noSiteReports;

  /// No description provided for @nextStepsLabel.
  ///
  /// In en, this message translates to:
  /// **'Next'**
  String get nextStepsLabel;

  /// No description provided for @exportTeamMonth.
  ///
  /// In en, this message translates to:
  /// **'Share team report'**
  String get exportTeamMonth;

  /// No description provided for @noTeamMembers.
  ///
  /// In en, this message translates to:
  /// **'No one reports to you yet.'**
  String get noTeamMembers;

  /// No description provided for @person.
  ///
  /// In en, this message translates to:
  /// **'Person'**
  String get person;

  /// No description provided for @daysShort.
  ///
  /// In en, this message translates to:
  /// **'{count}d'**
  String daysShort(int count);

  /// No description provided for @quickActions.
  ///
  /// In en, this message translates to:
  /// **'Quick actions'**
  String get quickActions;

  /// No description provided for @actionSiteReport.
  ///
  /// In en, this message translates to:
  /// **'Site report'**
  String get actionSiteReport;

  /// No description provided for @actionMaterials.
  ///
  /// In en, this message translates to:
  /// **'Materials'**
  String get actionMaterials;

  /// No description provided for @actionSafety.
  ///
  /// In en, this message translates to:
  /// **'Safety issue'**
  String get actionSafety;

  /// No description provided for @actionLeave.
  ///
  /// In en, this message translates to:
  /// **'Leave'**
  String get actionLeave;

  /// No description provided for @latestAnnouncement.
  ///
  /// In en, this message translates to:
  /// **'Latest announcement'**
  String get latestAnnouncement;

  /// No description provided for @seeAll.
  ///
  /// In en, this message translates to:
  /// **'See all'**
  String get seeAll;

  /// No description provided for @legendToday.
  ///
  /// In en, this message translates to:
  /// **'Today'**
  String get legendToday;

  /// No description provided for @backToToday.
  ///
  /// In en, this message translates to:
  /// **'Back to this month'**
  String get backToToday;

  /// No description provided for @onLeaveThatDay.
  ///
  /// In en, this message translates to:
  /// **'On approved leave this day.'**
  String get onLeaveThatDay;

  /// No description provided for @monthSummary.
  ///
  /// In en, this message translates to:
  /// **'Month summary'**
  String get monthSummary;

  /// No description provided for @mobileNumber.
  ///
  /// In en, this message translates to:
  /// **'Mobile number'**
  String get mobileNumber;

  /// No description provided for @enterMobile.
  ///
  /// In en, this message translates to:
  /// **'Enter your 10-digit mobile number'**
  String get enterMobile;

  /// No description provided for @sendCode.
  ///
  /// In en, this message translates to:
  /// **'Send code'**
  String get sendCode;

  /// No description provided for @smsCode.
  ///
  /// In en, this message translates to:
  /// **'SMS code'**
  String get smsCode;

  /// No description provided for @emailCode.
  ///
  /// In en, this message translates to:
  /// **'Email code'**
  String get emailCode;

  /// No description provided for @enterOtp.
  ///
  /// In en, this message translates to:
  /// **'Enter the 6-digit code'**
  String get enterOtp;

  /// No description provided for @verifyAndSignIn.
  ///
  /// In en, this message translates to:
  /// **'Verify and sign in'**
  String get verifyAndSignIn;

  /// No description provided for @resendCode.
  ///
  /// In en, this message translates to:
  /// **'Resend code'**
  String get resendCode;

  /// No description provided for @resendIn.
  ///
  /// In en, this message translates to:
  /// **'Resend in {seconds}s'**
  String resendIn(int seconds);

  /// No description provided for @emailCodeInstead.
  ///
  /// In en, this message translates to:
  /// **'Email me a code instead'**
  String get emailCodeInstead;

  /// No description provided for @smsCodeSentTo.
  ///
  /// In en, this message translates to:
  /// **'Code sent by SMS to {phone}'**
  String smsCodeSentTo(String phone);

  /// No description provided for @emailCodeSent.
  ///
  /// In en, this message translates to:
  /// **'If this number is registered, a login code has been sent to its email.'**
  String get emailCodeSent;

  /// No description provided for @usePasswordLogin.
  ///
  /// In en, this message translates to:
  /// **'Sign in with email and password'**
  String get usePasswordLogin;

  /// No description provided for @usePhoneLogin.
  ///
  /// In en, this message translates to:
  /// **'Sign in with mobile number'**
  String get usePhoneLogin;

  /// No description provided for @smsWrongCode.
  ///
  /// In en, this message translates to:
  /// **'Wrong code. Check the SMS and try again.'**
  String get smsWrongCode;

  /// No description provided for @smsExpired.
  ///
  /// In en, this message translates to:
  /// **'The code has expired. Send a new one.'**
  String get smsExpired;

  /// No description provided for @smsTooMany.
  ///
  /// In en, this message translates to:
  /// **'Too many attempts. Try again later or use the email code.'**
  String get smsTooMany;

  /// No description provided for @smsFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not verify the phone number. Try again or use the email code.'**
  String get smsFailed;
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) =>
      <String>['en', 'gu', 'hi'].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'en':
      return AppLocalizationsEn();
    case 'gu':
      return AppLocalizationsGu();
    case 'hi':
      return AppLocalizationsHi();
  }

  throw FlutterError(
    'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}
