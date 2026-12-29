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

  /// No description provided for @checkOutOptional.
  ///
  /// In en, this message translates to:
  /// **'Check out (optional)'**
  String get checkOutOptional;

  /// No description provided for @checkOutOptionalHint.
  ///
  /// In en, this message translates to:
  /// **'You are marked present. Check out only if you want your hours recorded.'**
  String get checkOutOptionalHint;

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
  /// **'Send this photo to your site WhatsApp group.'**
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
  /// **'At least 8 characters'**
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
  /// **'At {time} on working days, unless you\'ve already checked in'**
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
  /// **'Stamped with when and where it was taken, and uploaded with the report'**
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

  /// No description provided for @tsTabHours.
  ///
  /// In en, this message translates to:
  /// **'Hours'**
  String get tsTabHours;

  /// No description provided for @tsTabApprovals.
  ///
  /// In en, this message translates to:
  /// **'Timesheets'**
  String get tsTabApprovals;

  /// No description provided for @tsTabTeam.
  ///
  /// In en, this message translates to:
  /// **'Work hours'**
  String get tsTabTeam;

  /// No description provided for @tsPreviousWeek.
  ///
  /// In en, this message translates to:
  /// **'Previous week'**
  String get tsPreviousWeek;

  /// No description provided for @tsNextWeek.
  ///
  /// In en, this message translates to:
  /// **'Next week'**
  String get tsNextWeek;

  /// No description provided for @tsThisWeek.
  ///
  /// In en, this message translates to:
  /// **'This week'**
  String get tsThisWeek;

  /// No description provided for @tsStatusDraft.
  ///
  /// In en, this message translates to:
  /// **'Draft'**
  String get tsStatusDraft;

  /// No description provided for @tsStatusSubmitted.
  ///
  /// In en, this message translates to:
  /// **'Submitted'**
  String get tsStatusSubmitted;

  /// No description provided for @tsWeekTotal.
  ///
  /// In en, this message translates to:
  /// **'Week total'**
  String get tsWeekTotal;

  /// No description provided for @tsAttended.
  ///
  /// In en, this message translates to:
  /// **'Attended {hours}'**
  String tsAttended(String hours);

  /// No description provided for @tsNoAttendance.
  ///
  /// In en, this message translates to:
  /// **'No attendance hours'**
  String get tsNoAttendance;

  /// No description provided for @tsOverAttended.
  ///
  /// In en, this message translates to:
  /// **'Logged more than the {attended} attended. Check this day\'s hours.'**
  String tsOverAttended(String attended);

  /// No description provided for @tsLoggedWithoutAttendance.
  ///
  /// In en, this message translates to:
  /// **'Hours logged on a day without attendance hours (no check-in or no check-out). Check this day\'s hours.'**
  String get tsLoggedWithoutAttendance;

  /// No description provided for @tsNoHours.
  ///
  /// In en, this message translates to:
  /// **'No hours logged'**
  String get tsNoHours;

  /// No description provided for @tsTapDayToLog.
  ///
  /// In en, this message translates to:
  /// **'Tap a day to log your hours.'**
  String get tsTapDayToLog;

  /// No description provided for @tsSubmitWeek.
  ///
  /// In en, this message translates to:
  /// **'Submit week'**
  String get tsSubmitWeek;

  /// No description provided for @tsSubmitTitle.
  ///
  /// In en, this message translates to:
  /// **'Submit this week?'**
  String get tsSubmitTitle;

  /// No description provided for @tsSubmitBody.
  ///
  /// In en, this message translates to:
  /// **'{hours} for {week} will go to your team leader for approval. You can\'t change them unless you recall the week before it is reviewed.'**
  String tsSubmitBody(String hours, String week);

  /// No description provided for @tsSubmit.
  ///
  /// In en, this message translates to:
  /// **'Submit'**
  String get tsSubmit;

  /// No description provided for @tsSubmitted.
  ///
  /// In en, this message translates to:
  /// **'Week sent to your team leader.'**
  String get tsSubmitted;

  /// No description provided for @tsRecallWeek.
  ///
  /// In en, this message translates to:
  /// **'Recall week'**
  String get tsRecallWeek;

  /// No description provided for @tsRecalled.
  ///
  /// In en, this message translates to:
  /// **'Week recalled. You can change it now.'**
  String get tsRecalled;

  /// No description provided for @tsLockedSubmitted.
  ///
  /// In en, this message translates to:
  /// **'Waiting for your team leader. Recall the week to change it.'**
  String get tsLockedSubmitted;

  /// No description provided for @tsLockedApproved.
  ///
  /// In en, this message translates to:
  /// **'Approved. This week can no longer be changed.'**
  String get tsLockedApproved;

  /// No description provided for @tsLocked.
  ///
  /// In en, this message translates to:
  /// **'This week can\'t be changed.'**
  String get tsLocked;

  /// No description provided for @tsSubmittedAt.
  ///
  /// In en, this message translates to:
  /// **'Submitted {time}'**
  String tsSubmittedAt(String time);

  /// No description provided for @tsAddProject.
  ///
  /// In en, this message translates to:
  /// **'Add project'**
  String get tsAddProject;

  /// No description provided for @tsNoEntries.
  ///
  /// In en, this message translates to:
  /// **'No hours logged for this day. Add a project to start.'**
  String get tsNoEntries;

  /// No description provided for @tsTask.
  ///
  /// In en, this message translates to:
  /// **'Task (optional)'**
  String get tsTask;

  /// No description provided for @tsNoTask.
  ///
  /// In en, this message translates to:
  /// **'No specific task'**
  String get tsNoTask;

  /// No description provided for @tsChooseTask.
  ///
  /// In en, this message translates to:
  /// **'Choose a task'**
  String get tsChooseTask;

  /// No description provided for @tsDescription.
  ///
  /// In en, this message translates to:
  /// **'What did you work on? (optional)'**
  String get tsDescription;

  /// No description provided for @tsLessHours.
  ///
  /// In en, this message translates to:
  /// **'Half an hour less'**
  String get tsLessHours;

  /// No description provided for @tsMoreHours.
  ///
  /// In en, this message translates to:
  /// **'Half an hour more'**
  String get tsMoreHours;

  /// No description provided for @tsDayTotal.
  ///
  /// In en, this message translates to:
  /// **'Day total'**
  String get tsDayTotal;

  /// No description provided for @tsDayOver24.
  ///
  /// In en, this message translates to:
  /// **'A day can\'t have more than 24 hours.'**
  String get tsDayOver24;

  /// No description provided for @tsSaveHours.
  ///
  /// In en, this message translates to:
  /// **'Save hours'**
  String get tsSaveHours;

  /// No description provided for @tsSaved.
  ///
  /// In en, this message translates to:
  /// **'Hours saved.'**
  String get tsSaved;

  /// No description provided for @tsDiscardTitle.
  ///
  /// In en, this message translates to:
  /// **'Discard changes?'**
  String get tsDiscardTitle;

  /// No description provided for @tsDiscardBody.
  ///
  /// In en, this message translates to:
  /// **'Your changes to this day haven\'t been saved.'**
  String get tsDiscardBody;

  /// No description provided for @tsDiscard.
  ///
  /// In en, this message translates to:
  /// **'Discard'**
  String get tsDiscard;

  /// No description provided for @tsKeepEditing.
  ///
  /// In en, this message translates to:
  /// **'Keep editing'**
  String get tsKeepEditing;

  /// No description provided for @tsConnectToSave.
  ///
  /// In en, this message translates to:
  /// **'No connection. Connect to the internet to save.'**
  String get tsConnectToSave;

  /// No description provided for @tsErrWeekLocked.
  ///
  /// In en, this message translates to:
  /// **'This week has been submitted or approved, so it can\'t be changed.'**
  String get tsErrWeekLocked;

  /// No description provided for @tsErrProjectNotAllowed.
  ///
  /// In en, this message translates to:
  /// **'You can\'t log hours to this project. Ask your manager to add you to it.'**
  String get tsErrProjectNotAllowed;

  /// No description provided for @tsErrNoEmployee.
  ///
  /// In en, this message translates to:
  /// **'Your account isn\'t linked to an employee record. Ask HR to link it.'**
  String get tsErrNoEmployee;

  /// No description provided for @tsChooseProject.
  ///
  /// In en, this message translates to:
  /// **'Choose project'**
  String get tsChooseProject;

  /// No description provided for @tsSearchProjects.
  ///
  /// In en, this message translates to:
  /// **'Search projects'**
  String get tsSearchProjects;

  /// No description provided for @tsSearchHint.
  ///
  /// In en, this message translates to:
  /// **'Type 2 or more letters to search'**
  String get tsSearchHint;

  /// No description provided for @tsNoProjectsHint.
  ///
  /// In en, this message translates to:
  /// **'You\'re not on any project team yet. Ask your project manager to add you to the project team.'**
  String get tsNoProjectsHint;

  /// No description provided for @tsErrWeekNotSubmitted.
  ///
  /// In en, this message translates to:
  /// **'This week is no longer waiting for approval. Pull down to refresh.'**
  String get tsErrWeekNotSubmitted;

  /// No description provided for @tsNoProjectsFound.
  ///
  /// In en, this message translates to:
  /// **'No projects found for {query}.'**
  String tsNoProjectsFound(String query);

  /// No description provided for @tsNothingSubmitted.
  ///
  /// In en, this message translates to:
  /// **'No timesheets waiting. Submitted weeks appear here.'**
  String get tsNothingSubmitted;

  /// No description provided for @tsNoTeamWeeks.
  ///
  /// In en, this message translates to:
  /// **'No timesheets for this week yet.'**
  String get tsNoTeamWeeks;

  /// No description provided for @tsRejectTitle.
  ///
  /// In en, this message translates to:
  /// **'Reject timesheet'**
  String get tsRejectTitle;

  /// No description provided for @tsReasonTooShort.
  ///
  /// In en, this message translates to:
  /// **'Give a reason of at least 3 characters'**
  String get tsReasonTooShort;

  /// No description provided for @tsApproved.
  ///
  /// In en, this message translates to:
  /// **'Timesheet approved.'**
  String get tsApproved;

  /// No description provided for @tsRejected.
  ///
  /// In en, this message translates to:
  /// **'Timesheet rejected.'**
  String get tsRejected;

  /// No description provided for @tsHoursWorked.
  ///
  /// In en, this message translates to:
  /// **'Hours worked'**
  String get tsHoursWorked;

  /// No description provided for @tsAbsentHint.
  ///
  /// In en, this message translates to:
  /// **'Absent counts past days, except Sundays, with no attendance or approved leave.'**
  String get tsAbsentHint;

  /// No description provided for @errSessionExpired.
  ///
  /// In en, this message translates to:
  /// **'Your session has expired. Please sign in again.'**
  String get errSessionExpired;

  /// No description provided for @errNotAllowed.
  ///
  /// In en, this message translates to:
  /// **'You don\'t have permission to do this.'**
  String get errNotAllowed;

  /// No description provided for @errTooManyRequests.
  ///
  /// In en, this message translates to:
  /// **'Too many attempts. Please wait a minute and try again.'**
  String get errTooManyRequests;

  /// No description provided for @errServer.
  ///
  /// In en, this message translates to:
  /// **'The server had a problem. Please try again in a few minutes.'**
  String get errServer;

  /// No description provided for @errUnexpectedReply.
  ///
  /// In en, this message translates to:
  /// **'The app could not read the server\'s reply. Please try again, or update the app.'**
  String get errUnexpectedReply;

  /// No description provided for @syncRequestedCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 day reached the server after 24 hours and was sent as an attendance request.} other{{count} days reached the server after 24 hours and were sent as attendance requests.}}'**
  String syncRequestedCount(int count);

  /// No description provided for @syncNeedsActionCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 check-in was not accepted. See the Today screen.} other{{count} check-ins were not accepted. See the Today screen.}}'**
  String syncNeedsActionCount(int count);

  /// No description provided for @refusedTitle.
  ///
  /// In en, this message translates to:
  /// **'Not accepted by the server'**
  String get refusedTitle;

  /// No description provided for @refusedHint.
  ///
  /// In en, this message translates to:
  /// **'Send them as an attendance request for your approver, or discard them.'**
  String get refusedHint;

  /// No description provided for @refusedCheckIn.
  ///
  /// In en, this message translates to:
  /// **'Check-in · {when}'**
  String refusedCheckIn(String when);

  /// No description provided for @refusedCheckOut.
  ///
  /// In en, this message translates to:
  /// **'Check-out · {when}'**
  String refusedCheckOut(String when);

  /// No description provided for @refusedRequestNote.
  ///
  /// In en, this message translates to:
  /// **'Marked in the Ray Site app; the server did not accept the mark.'**
  String get refusedRequestNote;

  /// No description provided for @sendAsRequest.
  ///
  /// In en, this message translates to:
  /// **'Send as request'**
  String get sendAsRequest;

  /// No description provided for @markDiscard.
  ///
  /// In en, this message translates to:
  /// **'Discard'**
  String get markDiscard;

  /// No description provided for @discardMarksTitle.
  ///
  /// In en, this message translates to:
  /// **'Discard these marks?'**
  String get discardMarksTitle;

  /// No description provided for @discardMarksBody.
  ///
  /// In en, this message translates to:
  /// **'They will be removed from this phone and not sent.'**
  String get discardMarksBody;

  /// No description provided for @recoverFinishing.
  ///
  /// In en, this message translates to:
  /// **'Finishing the check-in that was interrupted…'**
  String get recoverFinishing;

  /// No description provided for @recoverTitle.
  ///
  /// In en, this message translates to:
  /// **'Unfinished attendance'**
  String get recoverTitle;

  /// No description provided for @recoverCheckInBody.
  ///
  /// In en, this message translates to:
  /// **'Your check-in at {time} stopped before the photo was saved. Take the photo now to finish it.'**
  String recoverCheckInBody(String time);

  /// No description provided for @recoverCheckOutBody.
  ///
  /// In en, this message translates to:
  /// **'Your check-out at {time} stopped before the photo was saved. Take the photo now to finish it.'**
  String recoverCheckOutBody(String time);

  /// No description provided for @recoverDiscarded.
  ///
  /// In en, this message translates to:
  /// **'An unfinished check-in from earlier was discarded. Please mark again.'**
  String get recoverDiscarded;

  /// No description provided for @markTakePhoto.
  ///
  /// In en, this message translates to:
  /// **'Take photo'**
  String get markTakePhoto;

  /// No description provided for @todayFromPhone.
  ///
  /// In en, this message translates to:
  /// **'Shown from this phone (saved {time}). It updates when the server is reachable.'**
  String todayFromPhone(String time);

  /// No description provided for @checkedInYesterdayAt.
  ///
  /// In en, this message translates to:
  /// **'Checked in yesterday at {time}'**
  String checkedInYesterdayAt(String time);

  /// No description provided for @officeNoProject.
  ///
  /// In en, this message translates to:
  /// **'Office (no project)'**
  String get officeNoProject;

  /// No description provided for @projectNamed.
  ///
  /// In en, this message translates to:
  /// **'Project: {name}'**
  String projectNamed(String name);

  /// No description provided for @chooseProject.
  ///
  /// In en, this message translates to:
  /// **'Book this check-in to'**
  String get chooseProject;

  /// No description provided for @projectsUnavailable.
  ///
  /// In en, this message translates to:
  /// **'Projects could not be loaded. Check your connection and try again.'**
  String get projectsUnavailable;

  /// No description provided for @locSendRequestInstead.
  ///
  /// In en, this message translates to:
  /// **'Send request instead'**
  String get locSendRequestInstead;

  /// No description provided for @locRequestNote.
  ///
  /// In en, this message translates to:
  /// **'GPS could not get a precise fix where I am working, so I am sending this as a request.'**
  String get locRequestNote;

  /// No description provided for @sitePhotoLimit.
  ///
  /// In en, this message translates to:
  /// **'You can add up to {count} more photos.'**
  String sitePhotoLimit(int count);

  /// No description provided for @sitePhotos.
  ///
  /// In en, this message translates to:
  /// **'Site photos'**
  String get sitePhotos;

  /// No description provided for @extraPhotosAdded.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 more photo added; it uploads with your attendance.} other{{count} more photos added; they upload with your attendance.}}'**
  String extraPhotosAdded(int count);

  /// No description provided for @addMorePhotos.
  ///
  /// In en, this message translates to:
  /// **'Add more photos'**
  String get addMorePhotos;

  /// No description provided for @photosSwipe.
  ///
  /// In en, this message translates to:
  /// **'{count} photos - swipe to see each'**
  String photosSwipe(int count);

  /// No description provided for @editReportTitle.
  ///
  /// In en, this message translates to:
  /// **'Edit daily report'**
  String get editReportTitle;

  /// No description provided for @myReports.
  ///
  /// In en, this message translates to:
  /// **'My reports'**
  String get myReports;

  /// No description provided for @myReportsEmpty.
  ///
  /// In en, this message translates to:
  /// **'You have not sent any daily reports yet.'**
  String get myReportsEmpty;

  /// No description provided for @reportExistsForDay.
  ///
  /// In en, this message translates to:
  /// **'You already sent a report for this project on this day.'**
  String get reportExistsForDay;

  /// No description provided for @reportExistsAcknowledged.
  ///
  /// In en, this message translates to:
  /// **'Your report for this day was acknowledged and can no longer be changed.'**
  String get reportExistsAcknowledged;

  /// No description provided for @editIt.
  ///
  /// In en, this message translates to:
  /// **'Edit it'**
  String get editIt;

  /// No description provided for @viewIt.
  ///
  /// In en, this message translates to:
  /// **'View'**
  String get viewIt;

  /// No description provided for @openExistingReportTitle.
  ///
  /// In en, this message translates to:
  /// **'Report already sent'**
  String get openExistingReportTitle;

  /// No description provided for @openExistingReportBody.
  ///
  /// In en, this message translates to:
  /// **'There is already a report for this project on this day. Open it to edit? What you typed here is replaced by that report; your new photos stay.'**
  String get openExistingReportBody;

  /// No description provided for @openReport.
  ///
  /// In en, this message translates to:
  /// **'Open report'**
  String get openReport;

  /// No description provided for @editingReport.
  ///
  /// In en, this message translates to:
  /// **'You are editing the report you sent.'**
  String get editingReport;

  /// No description provided for @saveChanges.
  ///
  /// In en, this message translates to:
  /// **'Save changes'**
  String get saveChanges;

  /// No description provided for @reportUpdated.
  ///
  /// In en, this message translates to:
  /// **'Report updated.'**
  String get reportUpdated;

  /// No description provided for @sectionWeather.
  ///
  /// In en, this message translates to:
  /// **'Weather'**
  String get sectionWeather;

  /// No description provided for @weatherClear.
  ///
  /// In en, this message translates to:
  /// **'Clear'**
  String get weatherClear;

  /// No description provided for @weatherCloudy.
  ///
  /// In en, this message translates to:
  /// **'Cloudy'**
  String get weatherCloudy;

  /// No description provided for @weatherRain.
  ///
  /// In en, this message translates to:
  /// **'Rain'**
  String get weatherRain;

  /// No description provided for @weatherHeavyRain.
  ///
  /// In en, this message translates to:
  /// **'Heavy rain'**
  String get weatherHeavyRain;

  /// No description provided for @weatherRemarks.
  ///
  /// In en, this message translates to:
  /// **'Weather remarks'**
  String get weatherRemarks;

  /// No description provided for @sectionManpower.
  ///
  /// In en, this message translates to:
  /// **'Manpower'**
  String get sectionManpower;

  /// No description provided for @addTrade.
  ///
  /// In en, this message translates to:
  /// **'Add trade'**
  String get addTrade;

  /// No description provided for @trade.
  ///
  /// In en, this message translates to:
  /// **'Trade'**
  String get trade;

  /// No description provided for @tradeMason.
  ///
  /// In en, this message translates to:
  /// **'Mason'**
  String get tradeMason;

  /// No description provided for @tradeCarpenter.
  ///
  /// In en, this message translates to:
  /// **'Carpenter'**
  String get tradeCarpenter;

  /// No description provided for @tradeBarBender.
  ///
  /// In en, this message translates to:
  /// **'Bar bender'**
  String get tradeBarBender;

  /// No description provided for @tradeHelper.
  ///
  /// In en, this message translates to:
  /// **'Helper'**
  String get tradeHelper;

  /// No description provided for @tradeOperator.
  ///
  /// In en, this message translates to:
  /// **'Operator'**
  String get tradeOperator;

  /// No description provided for @tradeSupervisor.
  ///
  /// In en, this message translates to:
  /// **'Supervisor'**
  String get tradeSupervisor;

  /// No description provided for @tradeEngineer.
  ///
  /// In en, this message translates to:
  /// **'Engineer'**
  String get tradeEngineer;

  /// No description provided for @ownCount.
  ///
  /// In en, this message translates to:
  /// **'Own staff'**
  String get ownCount;

  /// No description provided for @subcontractorCount.
  ///
  /// In en, this message translates to:
  /// **'Subcontractor'**
  String get subcontractorCount;

  /// No description provided for @workersCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 worker} other{{count} workers}}'**
  String workersCount(int count);

  /// No description provided for @invalidCount.
  ///
  /// In en, this message translates to:
  /// **'Enter a whole number'**
  String get invalidCount;

  /// No description provided for @sectionEquipment.
  ///
  /// In en, this message translates to:
  /// **'Equipment'**
  String get sectionEquipment;

  /// No description provided for @addEquipment.
  ///
  /// In en, this message translates to:
  /// **'Add equipment'**
  String get addEquipment;

  /// No description provided for @equipmentName.
  ///
  /// In en, this message translates to:
  /// **'Machine or equipment'**
  String get equipmentName;

  /// No description provided for @workingHours.
  ///
  /// In en, this message translates to:
  /// **'Working hours'**
  String get workingHours;

  /// No description provided for @idleHours.
  ///
  /// In en, this message translates to:
  /// **'Idle hours'**
  String get idleHours;

  /// No description provided for @equipmentHoursTooMany.
  ///
  /// In en, this message translates to:
  /// **'Working and idle hours add up to more than 24.'**
  String get equipmentHoursTooMany;

  /// No description provided for @sectionMaterialsReceived.
  ///
  /// In en, this message translates to:
  /// **'Materials received'**
  String get sectionMaterialsReceived;

  /// No description provided for @sectionMaterialsConsumed.
  ///
  /// In en, this message translates to:
  /// **'Materials consumed'**
  String get sectionMaterialsConsumed;

  /// No description provided for @addMaterial.
  ///
  /// In en, this message translates to:
  /// **'Add material'**
  String get addMaterial;

  /// No description provided for @sectionHindrances.
  ///
  /// In en, this message translates to:
  /// **'Hindrances'**
  String get sectionHindrances;

  /// No description provided for @addHindrance.
  ///
  /// In en, this message translates to:
  /// **'Add hindrance'**
  String get addHindrance;

  /// No description provided for @hindranceDescription.
  ///
  /// In en, this message translates to:
  /// **'What stopped work'**
  String get hindranceDescription;

  /// No description provided for @fromTime.
  ///
  /// In en, this message translates to:
  /// **'From'**
  String get fromTime;

  /// No description provided for @toTime.
  ///
  /// In en, this message translates to:
  /// **'To'**
  String get toTime;

  /// No description provided for @cause.
  ///
  /// In en, this message translates to:
  /// **'Cause'**
  String get cause;

  /// No description provided for @causeClient.
  ///
  /// In en, this message translates to:
  /// **'Client'**
  String get causeClient;

  /// No description provided for @causeWeather.
  ///
  /// In en, this message translates to:
  /// **'Weather'**
  String get causeWeather;

  /// No description provided for @causeMaterial.
  ///
  /// In en, this message translates to:
  /// **'Material'**
  String get causeMaterial;

  /// No description provided for @causeLabour.
  ///
  /// In en, this message translates to:
  /// **'Labour'**
  String get causeLabour;

  /// No description provided for @causeEquipment.
  ///
  /// In en, this message translates to:
  /// **'Equipment'**
  String get causeEquipment;

  /// No description provided for @causeDesign.
  ///
  /// In en, this message translates to:
  /// **'Design / drawings'**
  String get causeDesign;

  /// No description provided for @hindranceTimesInvalid.
  ///
  /// In en, this message translates to:
  /// **'Hindrance {number}: set both times; \"To\" must be after \"From\".'**
  String hindranceTimesInvalid(int number);

  /// No description provided for @sectionSafety.
  ///
  /// In en, this message translates to:
  /// **'Safety observations'**
  String get sectionSafety;

  /// No description provided for @safetyObservationsHint.
  ///
  /// In en, this message translates to:
  /// **'Unsafe acts or conditions seen, toolbox talk held'**
  String get safetyObservationsHint;

  /// No description provided for @sectionTemplate.
  ///
  /// In en, this message translates to:
  /// **'Project report form'**
  String get sectionTemplate;

  /// No description provided for @templateLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not load this project\'s report form.'**
  String get templateLoadFailed;

  /// No description provided for @templateNeedsCategories.
  ///
  /// In en, this message translates to:
  /// **'This project needs work entered under: {categories}'**
  String templateNeedsCategories(String categories);

  /// No description provided for @templateNeedsBlockers.
  ///
  /// In en, this message translates to:
  /// **'This project needs at least one blocker entry.'**
  String get templateNeedsBlockers;

  /// No description provided for @templateNeedsNextSteps.
  ///
  /// In en, this message translates to:
  /// **'This project needs at least one next step.'**
  String get templateNeedsNextSteps;

  /// No description provided for @templateNeedsFinancials.
  ///
  /// In en, this message translates to:
  /// **'This project needs payments or invoices reported.'**
  String get templateNeedsFinancials;

  /// No description provided for @templateNeedsPhoto.
  ///
  /// In en, this message translates to:
  /// **'{field}: add a site photo below.'**
  String templateNeedsPhoto(String field);

  /// No description provided for @sectionFinancials.
  ///
  /// In en, this message translates to:
  /// **'Payments and invoices'**
  String get sectionFinancials;

  /// No description provided for @paymentsProcessed.
  ///
  /// In en, this message translates to:
  /// **'Payments processed'**
  String get paymentsProcessed;

  /// No description provided for @invoicesReceived.
  ///
  /// In en, this message translates to:
  /// **'Invoices received'**
  String get invoicesReceived;

  /// No description provided for @vendor.
  ///
  /// In en, this message translates to:
  /// **'Vendor'**
  String get vendor;

  /// No description provided for @paymentReference.
  ///
  /// In en, this message translates to:
  /// **'Payment reference'**
  String get paymentReference;

  /// No description provided for @invalidNumber.
  ///
  /// In en, this message translates to:
  /// **'Enter a number'**
  String get invalidNumber;

  /// No description provided for @photoFieldHint.
  ///
  /// In en, this message translates to:
  /// **'Attach it under Site photos below.'**
  String get photoFieldHint;

  /// No description provided for @pickDate.
  ///
  /// In en, this message translates to:
  /// **'Pick a date'**
  String get pickDate;

  /// No description provided for @pickBoqItem.
  ///
  /// In en, this message translates to:
  /// **'Link to BOQ item'**
  String get pickBoqItem;

  /// No description provided for @searchBoq.
  ///
  /// In en, this message translates to:
  /// **'Search BOQ items'**
  String get searchBoq;

  /// No description provided for @unlinkBoq.
  ///
  /// In en, this message translates to:
  /// **'Not linked to BOQ'**
  String get unlinkBoq;

  /// No description provided for @quantityDone.
  ///
  /// In en, this message translates to:
  /// **'Quantity done'**
  String get quantityDone;

  /// No description provided for @quantityDoneHint.
  ///
  /// In en, this message translates to:
  /// **'e.g. 20 m³ of PCC'**
  String get quantityDoneHint;

  /// No description provided for @sectionNotes.
  ///
  /// In en, this message translates to:
  /// **'Next steps and notes'**
  String get sectionNotes;

  /// No description provided for @photosAlreadyAttached.
  ///
  /// In en, this message translates to:
  /// **'{count} already on the report'**
  String photosAlreadyAttached(int count);

  /// No description provided for @photosLimit.
  ///
  /// In en, this message translates to:
  /// **'Up to {max} photos'**
  String photosLimit(int max);

  /// No description provided for @photoNoLocation.
  ///
  /// In en, this message translates to:
  /// **'Location unavailable'**
  String get photoNoLocation;

  /// No description provided for @photoSavedWithoutLocation.
  ///
  /// In en, this message translates to:
  /// **'No GPS fix: the photo is kept and stamped \"location unavailable\".'**
  String get photoSavedWithoutLocation;

  /// No description provided for @photosRetryHint.
  ///
  /// In en, this message translates to:
  /// **'They upload by themselves when the connection allows.'**
  String get photosRetryHint;

  /// No description provided for @photoNotUploaded.
  ///
  /// In en, this message translates to:
  /// **'Photo not uploaded'**
  String get photoNotUploaded;

  /// No description provided for @dismiss.
  ///
  /// In en, this message translates to:
  /// **'Dismiss'**
  String get dismiss;

  /// No description provided for @reportSavedPhotosUploading.
  ///
  /// In en, this message translates to:
  /// **'Report saved. Photos are uploading.'**
  String get reportSavedPhotosUploading;

  /// No description provided for @safetyReportSentPhotosUploading.
  ///
  /// In en, this message translates to:
  /// **'Safety report sent. Photos are uploading.'**
  String get safetyReportSentPhotosUploading;

  /// No description provided for @photosUploadFailed.
  ///
  /// In en, this message translates to:
  /// **'Some photos could not be uploaded yet. Retry from the report list.'**
  String get photosUploadFailed;

  /// No description provided for @sharePromptReport.
  ///
  /// In en, this message translates to:
  /// **'Your photos are saved with the report in RayERP. You can also share them to your site WhatsApp group.'**
  String get sharePromptReport;

  /// No description provided for @unsentFormTitle.
  ///
  /// In en, this message translates to:
  /// **'Keep this form?'**
  String get unsentFormTitle;

  /// No description provided for @unsentFormBody.
  ///
  /// In en, this message translates to:
  /// **'It has not been sent. Keep it as a draft to finish later, or discard it.'**
  String get unsentFormBody;

  /// No description provided for @keepDraft.
  ///
  /// In en, this message translates to:
  /// **'Keep draft'**
  String get keepDraft;

  /// No description provided for @discardDraft.
  ///
  /// In en, this message translates to:
  /// **'Discard'**
  String get discardDraft;

  /// No description provided for @draftRestored.
  ///
  /// In en, this message translates to:
  /// **'Your unsent draft was restored.'**
  String get draftRestored;

  /// No description provided for @reportDetailTitle.
  ///
  /// In en, this message translates to:
  /// **'Daily report'**
  String get reportDetailTitle;

  /// No description provided for @editReport.
  ///
  /// In en, this message translates to:
  /// **'Edit report'**
  String get editReport;

  /// No description provided for @wordSubmitted.
  ///
  /// In en, this message translates to:
  /// **'Submitted'**
  String get wordSubmitted;

  /// No description provided for @wordDraft.
  ///
  /// In en, this message translates to:
  /// **'Draft'**
  String get wordDraft;

  /// No description provided for @wordInvestigating.
  ///
  /// In en, this message translates to:
  /// **'Under investigation'**
  String get wordInvestigating;

  /// No description provided for @wordClosed.
  ///
  /// In en, this message translates to:
  /// **'Closed'**
  String get wordClosed;

  /// No description provided for @wordReceived.
  ///
  /// In en, this message translates to:
  /// **'Received'**
  String get wordReceived;

  /// No description provided for @photoTakenAt.
  ///
  /// In en, this message translates to:
  /// **'Taken {time}'**
  String photoTakenAt(String time);

  /// No description provided for @incidentPhotoCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 photo} other{{count} photos}}'**
  String incidentPhotoCount(int count);

  /// No description provided for @cancelRequest.
  ///
  /// In en, this message translates to:
  /// **'Cancel request'**
  String get cancelRequest;

  /// No description provided for @cancelRequestConfirm.
  ///
  /// In en, this message translates to:
  /// **'Withdraw this request? Management will no longer see it.'**
  String get cancelRequestConfirm;

  /// No description provided for @keepIt.
  ///
  /// In en, this message translates to:
  /// **'No, keep it'**
  String get keepIt;

  /// No description provided for @requestCancelled.
  ///
  /// In en, this message translates to:
  /// **'Request cancelled.'**
  String get requestCancelled;

  /// No description provided for @markReceived.
  ///
  /// In en, this message translates to:
  /// **'Mark received'**
  String get markReceived;

  /// No description provided for @receivedNoteLabel.
  ///
  /// In en, this message translates to:
  /// **'Note (optional): what arrived, any shortfall'**
  String get receivedNoteLabel;

  /// No description provided for @materialsMarkedReceived.
  ///
  /// In en, this message translates to:
  /// **'Marked as received.'**
  String get materialsMarkedReceived;

  /// No description provided for @receivedNoteLine.
  ///
  /// In en, this message translates to:
  /// **'On receipt: {note}'**
  String receivedNoteLine(String note);

  /// No description provided for @fixHighlighted.
  ///
  /// In en, this message translates to:
  /// **'Fix the fields marked in red.'**
  String get fixHighlighted;

  /// No description provided for @leaveBalanceTitle.
  ///
  /// In en, this message translates to:
  /// **'Leave balance'**
  String get leaveBalanceTitle;

  /// No description provided for @leaveBalanceLeft.
  ///
  /// In en, this message translates to:
  /// **'{left} of {total} left'**
  String leaveBalanceLeft(String left, String total);

  /// No description provided for @leaveBalanceDetail.
  ///
  /// In en, this message translates to:
  /// **'Used {used}  |  Waiting {pending}'**
  String leaveBalanceDetail(String used, String pending);

  /// No description provided for @leaveDaysFraction.
  ///
  /// In en, this message translates to:
  /// **'{count} days'**
  String leaveDaysFraction(String count);

  /// No description provided for @halfDay.
  ///
  /// In en, this message translates to:
  /// **'Half day'**
  String get halfDay;

  /// No description provided for @halfDayFirst.
  ///
  /// In en, this message translates to:
  /// **'First half'**
  String get halfDayFirst;

  /// No description provided for @halfDaySecond.
  ///
  /// In en, this message translates to:
  /// **'Second half'**
  String get halfDaySecond;

  /// No description provided for @halfDayFirstLabel.
  ///
  /// In en, this message translates to:
  /// **'Half day (first half)'**
  String get halfDayFirstLabel;

  /// No description provided for @halfDaySecondLabel.
  ///
  /// In en, this message translates to:
  /// **'Half day (second half)'**
  String get halfDaySecondLabel;

  /// No description provided for @leaveCounting.
  ///
  /// In en, this message translates to:
  /// **'Counting leave days...'**
  String get leaveCounting;

  /// No description provided for @leaveCharged.
  ///
  /// In en, this message translates to:
  /// **'Leave days: {days}'**
  String leaveCharged(String days);

  /// No description provided for @leaveWeeklyOffsFree.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 weekly off is not counted} other{{count} weekly offs are not counted}}'**
  String leaveWeeklyOffsFree(int count);

  /// No description provided for @leaveHolidaysFree.
  ///
  /// In en, this message translates to:
  /// **'Holidays not counted: {names}'**
  String leaveHolidaysFree(String names);

  /// No description provided for @leaveAllDaysCount.
  ///
  /// In en, this message translates to:
  /// **'Weekly offs and holidays count as leave days.'**
  String get leaveAllDaysCount;

  /// No description provided for @leaveOnlyDaysOff.
  ///
  /// In en, this message translates to:
  /// **'These dates are all weekly offs or holidays. Choose working days.'**
  String get leaveOnlyDaysOff;

  /// No description provided for @leaveOverBalance.
  ///
  /// In en, this message translates to:
  /// **'This is more than the {left} days left of this leave. Your manager decides.'**
  String leaveOverBalance(String left);

  /// No description provided for @leaveCountFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t count the days now. They are counted when you send.'**
  String get leaveCountFailed;

  /// No description provided for @cancelLeave.
  ///
  /// In en, this message translates to:
  /// **'Cancel leave'**
  String get cancelLeave;

  /// No description provided for @cancelLeaveTitle.
  ///
  /// In en, this message translates to:
  /// **'Cancel this leave?'**
  String get cancelLeaveTitle;

  /// No description provided for @cancelLeaveBody.
  ///
  /// In en, this message translates to:
  /// **'Your manager will be told. You can apply again later.'**
  String get cancelLeaveBody;

  /// No description provided for @keepLeave.
  ///
  /// In en, this message translates to:
  /// **'Keep leave'**
  String get keepLeave;

  /// No description provided for @leaveCancelled.
  ///
  /// In en, this message translates to:
  /// **'Leave cancelled.'**
  String get leaveCancelled;

  /// No description provided for @reasonOptional.
  ///
  /// In en, this message translates to:
  /// **'Reason (optional)'**
  String get reasonOptional;

  /// No description provided for @selectForBulk.
  ///
  /// In en, this message translates to:
  /// **'Select'**
  String get selectForBulk;

  /// No description provided for @selectAll.
  ///
  /// In en, this message translates to:
  /// **'Select all'**
  String get selectAll;

  /// No description provided for @clearSelection.
  ///
  /// In en, this message translates to:
  /// **'Clear'**
  String get clearSelection;

  /// No description provided for @selectedCount.
  ///
  /// In en, this message translates to:
  /// **'{count} selected'**
  String selectedCount(int count);

  /// No description provided for @approveSelected.
  ///
  /// In en, this message translates to:
  /// **'Approve ({count})'**
  String approveSelected(int count);

  /// No description provided for @rejectSelected.
  ///
  /// In en, this message translates to:
  /// **'Reject ({count})'**
  String rejectSelected(int count);

  /// No description provided for @rejectSelectedTitle.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{Reject 1 request} other{Reject {count} requests}}'**
  String rejectSelectedTitle(int count);

  /// No description provided for @bulkDecided.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 request decided.} other{{count} requests decided.}}'**
  String bulkDecided(int count);

  /// No description provided for @bulkPartlyDecided.
  ///
  /// In en, this message translates to:
  /// **'{done} decided, {failed} not. {reason}'**
  String bulkPartlyDecided(int done, int failed, String reason);

  /// No description provided for @noAttendanceToReview.
  ///
  /// In en, this message translates to:
  /// **'No check-ins waiting. New check-ins and attendance requests appear here.'**
  String get noAttendanceToReview;

  /// No description provided for @noLeaveToReview.
  ///
  /// In en, this message translates to:
  /// **'No leave requests waiting.'**
  String get noLeaveToReview;

  /// No description provided for @noMaterialsToReview.
  ///
  /// In en, this message translates to:
  /// **'No material requests waiting.'**
  String get noMaterialsToReview;

  /// No description provided for @noIncidentsToReview.
  ///
  /// In en, this message translates to:
  /// **'No open safety reports.'**
  String get noIncidentsToReview;

  /// No description provided for @teamOnLeave.
  ///
  /// In en, this message translates to:
  /// **'On leave'**
  String get teamOnLeave;

  /// No description provided for @teamOff.
  ///
  /// In en, this message translates to:
  /// **'Off today'**
  String get teamOff;

  /// No description provided for @teamWeeklyOff.
  ///
  /// In en, this message translates to:
  /// **'Weekly off'**
  String get teamWeeklyOff;

  /// No description provided for @teamHoliday.
  ///
  /// In en, this message translates to:
  /// **'Holiday: {name}'**
  String teamHoliday(String name);

  /// No description provided for @markAttendance.
  ///
  /// In en, this message translates to:
  /// **'Mark attendance'**
  String get markAttendance;

  /// No description provided for @correctAttendance.
  ///
  /// In en, this message translates to:
  /// **'Correct'**
  String get correctAttendance;

  /// No description provided for @markAttendanceFor.
  ///
  /// In en, this message translates to:
  /// **'Mark attendance for {name}'**
  String markAttendanceFor(String name);

  /// No description provided for @correctAttendanceFor.
  ///
  /// In en, this message translates to:
  /// **'Correct attendance for {name}'**
  String correctAttendanceFor(String name);

  /// No description provided for @teamMarkIntro.
  ///
  /// In en, this message translates to:
  /// **'For someone who can\'t mark it from their own phone. Another manager approves it.'**
  String get teamMarkIntro;

  /// No description provided for @teamMarkReasonHint.
  ///
  /// In en, this message translates to:
  /// **'Why you are marking it, e.g. phone not working'**
  String get teamMarkReasonHint;

  /// No description provided for @teamCorrectReasonHint.
  ///
  /// In en, this message translates to:
  /// **'What was wrong, e.g. forgot to check out'**
  String get teamCorrectReasonHint;

  /// No description provided for @teamMarkSent.
  ///
  /// In en, this message translates to:
  /// **'Saved. It goes to another manager for approval.'**
  String get teamMarkSent;

  /// No description provided for @legendHoliday.
  ///
  /// In en, this message translates to:
  /// **'Holiday'**
  String get legendHoliday;

  /// No description provided for @legendWeeklyOff.
  ///
  /// In en, this message translates to:
  /// **'Weekly off'**
  String get legendWeeklyOff;

  /// No description provided for @channelReminders.
  ///
  /// In en, this message translates to:
  /// **'Attendance reminders'**
  String get channelReminders;

  /// No description provided for @channelRemindersDescription.
  ///
  /// In en, this message translates to:
  /// **'Check-in and check-out reminders'**
  String get channelRemindersDescription;

  /// No description provided for @channelAlerts.
  ///
  /// In en, this message translates to:
  /// **'Approvals and updates'**
  String get channelAlerts;

  /// No description provided for @channelAlertsDescription.
  ///
  /// In en, this message translates to:
  /// **'New approvals, leave decisions and announcements'**
  String get channelAlertsDescription;

  /// No description provided for @removeAnnouncementTitle.
  ///
  /// In en, this message translates to:
  /// **'Remove this announcement?'**
  String get removeAnnouncementTitle;

  /// No description provided for @removeAnnouncementBody.
  ///
  /// In en, this message translates to:
  /// **'It is removed for everyone it was sent to.'**
  String get removeAnnouncementBody;

  /// No description provided for @announcementRemoved.
  ///
  /// In en, this message translates to:
  /// **'Announcement removed.'**
  String get announcementRemoved;

  /// No description provided for @audienceMyTeam.
  ///
  /// In en, this message translates to:
  /// **'My team'**
  String get audienceMyTeam;

  /// No description provided for @announcementsHintTeamLeader.
  ///
  /// In en, this message translates to:
  /// **'Notices, and announcements to your team'**
  String get announcementsHintTeamLeader;

  /// No description provided for @roleRoot.
  ///
  /// In en, this message translates to:
  /// **'Root (full access)'**
  String get roleRoot;

  /// No description provided for @roleAdmin.
  ///
  /// In en, this message translates to:
  /// **'Administrator'**
  String get roleAdmin;

  /// No description provided for @roleManager.
  ///
  /// In en, this message translates to:
  /// **'Manager'**
  String get roleManager;

  /// No description provided for @roleEmployee.
  ///
  /// In en, this message translates to:
  /// **'Employee'**
  String get roleEmployee;

  /// No description provided for @rolePending.
  ///
  /// In en, this message translates to:
  /// **'Waiting for approval'**
  String get rolePending;

  /// No description provided for @currentPasswordWrong.
  ///
  /// In en, this message translates to:
  /// **'The current password is wrong.'**
  String get currentPasswordWrong;

  /// No description provided for @noEmployeeTitle.
  ///
  /// In en, this message translates to:
  /// **'Account not linked to an employee'**
  String get noEmployeeTitle;

  /// No description provided for @noEmployeeBody.
  ///
  /// In en, this message translates to:
  /// **'Attendance, leave and team tabs need an employee record. Ask HR to link your account.'**
  String get noEmployeeBody;

  /// No description provided for @joinButton.
  ///
  /// In en, this message translates to:
  /// **'First time? Join Ray Site'**
  String get joinButton;

  /// No description provided for @joinTitle.
  ///
  /// In en, this message translates to:
  /// **'Join Ray Site'**
  String get joinTitle;

  /// No description provided for @joinLoginIntro.
  ///
  /// In en, this message translates to:
  /// **'Enter the joining email and password that HR gave you.'**
  String get joinLoginIntro;

  /// No description provided for @joinEmail.
  ///
  /// In en, this message translates to:
  /// **'Joining email'**
  String get joinEmail;

  /// No description provided for @joinPassword.
  ///
  /// In en, this message translates to:
  /// **'Joining password'**
  String get joinPassword;

  /// No description provided for @joinContinue.
  ///
  /// In en, this message translates to:
  /// **'Continue'**
  String get joinContinue;

  /// No description provided for @joinWhoTitle.
  ///
  /// In en, this message translates to:
  /// **'Who are you?'**
  String get joinWhoTitle;

  /// No description provided for @joinWhoIntro.
  ///
  /// In en, this message translates to:
  /// **'Search for your name as HR entered it.'**
  String get joinWhoIntro;

  /// No description provided for @joinSearchLabel.
  ///
  /// In en, this message translates to:
  /// **'Your name'**
  String get joinSearchLabel;

  /// No description provided for @joinSearchMin.
  ///
  /// In en, this message translates to:
  /// **'Type at least 3 letters of your name.'**
  String get joinSearchMin;

  /// No description provided for @joinNoMatch.
  ///
  /// In en, this message translates to:
  /// **'Nobody found with that name. Check the spelling or ask HR.'**
  String get joinNoMatch;

  /// No description provided for @joinPhoneEnding.
  ///
  /// In en, this message translates to:
  /// **'Phone ••••{digits}'**
  String joinPhoneEnding(String digits);

  /// No description provided for @joinNoPhone.
  ///
  /// In en, this message translates to:
  /// **'No phone on record'**
  String get joinNoPhone;

  /// No description provided for @joinIsThisYou.
  ///
  /// In en, this message translates to:
  /// **'Is this you?'**
  String get joinIsThisYou;

  /// No description provided for @joinYesThisIsMe.
  ///
  /// In en, this message translates to:
  /// **'Yes, this is me'**
  String get joinYesThisIsMe;

  /// No description provided for @joinSetLoginTitle.
  ///
  /// In en, this message translates to:
  /// **'Set your login'**
  String get joinSetLoginTitle;

  /// No description provided for @joinSetLoginIntro.
  ///
  /// In en, this message translates to:
  /// **'You will sign in to Ray Site with this email and password.'**
  String get joinSetLoginIntro;

  /// No description provided for @joinYourEmail.
  ///
  /// In en, this message translates to:
  /// **'Your email'**
  String get joinYourEmail;

  /// No description provided for @joinNotYou.
  ///
  /// In en, this message translates to:
  /// **'Not you?'**
  String get joinNotYou;

  /// No description provided for @joinSubmit.
  ///
  /// In en, this message translates to:
  /// **'Send for approval'**
  String get joinSubmit;

  /// No description provided for @joinWaitingTitle.
  ///
  /// In en, this message translates to:
  /// **'Waiting for approval'**
  String get joinWaitingTitle;

  /// No description provided for @joinWaitingBody.
  ///
  /// In en, this message translates to:
  /// **'Your team leader {name} needs to confirm it\'s you. You can sign in once they approve.'**
  String joinWaitingBody(String name);

  /// No description provided for @joinWaitingBodyNoName.
  ///
  /// In en, this message translates to:
  /// **'Your team leader needs to confirm it\'s you. You can sign in once they approve.'**
  String get joinWaitingBodyNoName;

  /// No description provided for @joinCheckNow.
  ///
  /// In en, this message translates to:
  /// **'Check now'**
  String get joinCheckNow;

  /// No description provided for @joinStillWaiting.
  ///
  /// In en, this message translates to:
  /// **'Not approved yet. Check again a little later.'**
  String get joinStillWaiting;

  /// No description provided for @joinNotApproved.
  ///
  /// In en, this message translates to:
  /// **'Not approved; ask your team leader.'**
  String get joinNotApproved;

  /// No description provided for @joinUseAnotherAccount.
  ///
  /// In en, this message translates to:
  /// **'Sign in with another account'**
  String get joinUseAnotherAccount;

  /// No description provided for @joinSessionEnded.
  ///
  /// In en, this message translates to:
  /// **'Your joining time ran out. Enter the joining login again.'**
  String get joinSessionEnded;

  /// No description provided for @errPhoneLoginDisabled.
  ///
  /// In en, this message translates to:
  /// **'Phone sign-in is turned off. Sign in with your email and password.'**
  String get errPhoneLoginDisabled;

  /// No description provided for @errJoinInvalid.
  ///
  /// In en, this message translates to:
  /// **'Wrong joining email or password. Ask HR for the joining login.'**
  String get errJoinInvalid;

  /// No description provided for @errJoiningDisabled.
  ///
  /// In en, this message translates to:
  /// **'Joining is closed right now. Ask HR.'**
  String get errJoiningDisabled;

  /// No description provided for @errEmailInUse.
  ///
  /// In en, this message translates to:
  /// **'This email is already used.'**
  String get errEmailInUse;

  /// No description provided for @errDeviceInUse.
  ///
  /// In en, this message translates to:
  /// **'This phone is already used by another account.'**
  String get errDeviceInUse;

  /// No description provided for @errDeviceLocked.
  ///
  /// In en, this message translates to:
  /// **'This account is locked to another phone. Ask your team leader to reset it.'**
  String get errDeviceLocked;

  /// No description provided for @errAccountPending.
  ///
  /// In en, this message translates to:
  /// **'Your team leader has not approved your account yet.'**
  String get errAccountPending;

  /// No description provided for @tabNewJoiners.
  ///
  /// In en, this message translates to:
  /// **'New joiners'**
  String get tabNewJoiners;

  /// No description provided for @noNewJoiners.
  ///
  /// In en, this message translates to:
  /// **'No new joiners waiting.'**
  String get noNewJoiners;

  /// No description provided for @joinerRequestedOn.
  ///
  /// In en, this message translates to:
  /// **'Asked on {date}'**
  String joinerRequestedOn(String date);

  /// No description provided for @joinerApproved.
  ///
  /// In en, this message translates to:
  /// **'Approved. They can sign in now.'**
  String get joinerApproved;

  /// No description provided for @joinerRejected.
  ///
  /// In en, this message translates to:
  /// **'Joining request rejected.'**
  String get joinerRejected;

  /// No description provided for @rejectJoiner.
  ///
  /// In en, this message translates to:
  /// **'Reject joiner'**
  String get rejectJoiner;

  /// No description provided for @resetPhone.
  ///
  /// In en, this message translates to:
  /// **'Reset phone'**
  String get resetPhone;

  /// No description provided for @resetPhoneTitle.
  ///
  /// In en, this message translates to:
  /// **'Reset phone for {name}?'**
  String resetPhoneTitle(String name);

  /// No description provided for @resetPhoneBody.
  ///
  /// In en, this message translates to:
  /// **'Their account will work on the next phone they sign in on. Do this only when they have a new phone.'**
  String get resetPhoneBody;

  /// No description provided for @resetPhoneDone.
  ///
  /// In en, this message translates to:
  /// **'Phone reset for {name}. They can sign in on their new phone.'**
  String resetPhoneDone(String name);

  /// No description provided for @errEmployeeNotFound.
  ///
  /// In en, this message translates to:
  /// **'This person is not on the list any more. Search again or ask HR.'**
  String get errEmployeeNotFound;

  /// No description provided for @errPasswordLength.
  ///
  /// In en, this message translates to:
  /// **'Use a password of 8 to 128 characters.'**
  String get errPasswordLength;

  /// No description provided for @errEmailNotAllowed.
  ///
  /// In en, this message translates to:
  /// **'Use your own email, not the joining email.'**
  String get errEmailNotAllowed;

  /// No description provided for @errDeviceIdInvalid.
  ///
  /// In en, this message translates to:
  /// **'This phone could not be identified. Close the app, open it again and try again.'**
  String get errDeviceIdInvalid;

  /// No description provided for @errAlreadyClaimed.
  ///
  /// In en, this message translates to:
  /// **'Someone has already joined with this name. Ask your team leader.'**
  String get errAlreadyClaimed;

  /// No description provided for @errClaimDecided.
  ///
  /// In en, this message translates to:
  /// **'Someone has already dealt with this joiner.'**
  String get errClaimDecided;

  /// No description provided for @errInvalidReason.
  ///
  /// In en, this message translates to:
  /// **'Check the reason and try again.'**
  String get errInvalidReason;

  /// No description provided for @shareErrorLog.
  ///
  /// In en, this message translates to:
  /// **'Share error log'**
  String get shareErrorLog;

  /// No description provided for @shareErrorLogHint.
  ///
  /// In en, this message translates to:
  /// **'Send this to support if the app misbehaves. It holds only app errors.'**
  String get shareErrorLogHint;

  /// No description provided for @errorLogEmpty.
  ///
  /// In en, this message translates to:
  /// **'No errors recorded on this phone.'**
  String get errorLogEmpty;

  /// No description provided for @joinReportsTo.
  ///
  /// In en, this message translates to:
  /// **'Reports to {name}'**
  String joinReportsTo(String name);

  /// No description provided for @errDayAlreadyRecorded.
  ///
  /// In en, this message translates to:
  /// **'This day is already recorded. Ask your team leader to correct it.'**
  String get errDayAlreadyRecorded;

  /// No description provided for @errPayrollLocked.
  ///
  /// In en, this message translates to:
  /// **'Payroll for this month is approved. Ask HR to change it.'**
  String get errPayrollLocked;

  /// No description provided for @appUpdateTitle.
  ///
  /// In en, this message translates to:
  /// **'Update available'**
  String get appUpdateTitle;

  /// No description provided for @appUpdateReady.
  ///
  /// In en, this message translates to:
  /// **'Version {version} of Ray Site is ready.'**
  String appUpdateReady(String version);

  /// No description provided for @appUpdateNow.
  ///
  /// In en, this message translates to:
  /// **'Update'**
  String get appUpdateNow;

  /// No description provided for @appUpdateLater.
  ///
  /// In en, this message translates to:
  /// **'Later'**
  String get appUpdateLater;

  /// No description provided for @appUpdateDownloading.
  ///
  /// In en, this message translates to:
  /// **'Downloading the update… {percent}%'**
  String appUpdateDownloading(int percent);

  /// No description provided for @appUpdateFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not download the update. Please try again.'**
  String get appUpdateFailed;

  /// No description provided for @appUpdateAllowInstall.
  ///
  /// In en, this message translates to:
  /// **'Allow Ray Site to install apps, then tap Update again.'**
  String get appUpdateAllowInstall;

  /// No description provided for @tsAddWork.
  ///
  /// In en, this message translates to:
  /// **'Add work'**
  String get tsAddWork;

  /// No description provided for @tsWorkLabel.
  ///
  /// In en, this message translates to:
  /// **'Work'**
  String get tsWorkLabel;

  /// No description provided for @tsWorkLabelOptional.
  ///
  /// In en, this message translates to:
  /// **'Work (optional)'**
  String get tsWorkLabelOptional;

  /// No description provided for @tsWorkLabelHint.
  ///
  /// In en, this message translates to:
  /// **'e.g. Site survey, drawings, office work'**
  String get tsWorkLabelHint;

  /// No description provided for @tsWorkLabelRequired.
  ///
  /// In en, this message translates to:
  /// **'Say what you worked on'**
  String get tsWorkLabelRequired;

  /// No description provided for @tsNoProject.
  ///
  /// In en, this message translates to:
  /// **'No project'**
  String get tsNoProject;

  /// No description provided for @privacyPolicy.
  ///
  /// In en, this message translates to:
  /// **'Privacy policy'**
  String get privacyPolicy;

  /// No description provided for @termsOfUse.
  ///
  /// In en, this message translates to:
  /// **'Terms of use'**
  String get termsOfUse;

  /// No description provided for @support.
  ///
  /// In en, this message translates to:
  /// **'Support'**
  String get support;

  /// No description provided for @couldNotOpenPage.
  ///
  /// In en, this message translates to:
  /// **'Could not open the page. Check that a browser is installed.'**
  String get couldNotOpenPage;

  /// No description provided for @deleteAccount.
  ///
  /// In en, this message translates to:
  /// **'Delete my account'**
  String get deleteAccount;

  /// No description provided for @deleteAccountHint.
  ///
  /// In en, this message translates to:
  /// **'Ask for your account to be deleted'**
  String get deleteAccountHint;

  /// No description provided for @deleteAccountIntro.
  ///
  /// In en, this message translates to:
  /// **'Send a request to delete your Ray Site and RayERP account. Your account keeps working until the request is carried out, and you can cancel it until then. This cannot be undone afterwards.'**
  String get deleteAccountIntro;

  /// No description provided for @deleteAccountErased.
  ///
  /// In en, this message translates to:
  /// **'Deleted: your login email, login phone number and password, the link to this phone, and its notification token. Send any attendance still waiting on this phone first.'**
  String get deleteAccountErased;

  /// No description provided for @deleteAccountKept.
  ///
  /// In en, this message translates to:
  /// **'Kept as long as the law or payroll requires: employment, pay, attendance, leave, timesheet and site records.'**
  String get deleteAccountKept;

  /// No description provided for @deleteAccountMore.
  ///
  /// In en, this message translates to:
  /// **'Read more about account deletion'**
  String get deleteAccountMore;

  /// No description provided for @deleteAccountPassword.
  ///
  /// In en, this message translates to:
  /// **'Your password, to confirm'**
  String get deleteAccountPassword;

  /// No description provided for @deleteAccountWrongPassword.
  ///
  /// In en, this message translates to:
  /// **'The password is wrong.'**
  String get deleteAccountWrongPassword;

  /// No description provided for @deleteAccountSend.
  ///
  /// In en, this message translates to:
  /// **'Send deletion request'**
  String get deleteAccountSend;

  /// No description provided for @deleteAccountSent.
  ///
  /// In en, this message translates to:
  /// **'Your deletion request was sent.'**
  String get deleteAccountSent;

  /// No description provided for @deleteAccountPending.
  ///
  /// In en, this message translates to:
  /// **'You asked for your account to be deleted on {date}. We will email you when it is done.'**
  String deleteAccountPending(String date);

  /// No description provided for @deleteAccountWithdraw.
  ///
  /// In en, this message translates to:
  /// **'Cancel my request'**
  String get deleteAccountWithdraw;

  /// No description provided for @deleteAccountWithdrawn.
  ///
  /// In en, this message translates to:
  /// **'Your deletion request was cancelled.'**
  String get deleteAccountWithdrawn;

  /// No description provided for @photoGallery.
  ///
  /// In en, this message translates to:
  /// **'Photo gallery'**
  String get photoGallery;

  /// No description provided for @photoGalleryHint.
  ///
  /// In en, this message translates to:
  /// **'Attendance photos of the last 7 days'**
  String get photoGalleryHint;

  /// No description provided for @photoGalleryNote.
  ///
  /// In en, this message translates to:
  /// **'Photos are kept for {days} days, then deleted.'**
  String photoGalleryNote(int days);

  /// No description provided for @photoGalleryEmpty.
  ///
  /// In en, this message translates to:
  /// **'No attendance photos in the last {days} days.'**
  String photoGalleryEmpty(int days);

  /// No description provided for @myPhotos.
  ///
  /// In en, this message translates to:
  /// **'My photos'**
  String get myPhotos;

  /// No description provided for @teamPhotos.
  ///
  /// In en, this message translates to:
  /// **'Team photos'**
  String get teamPhotos;

  /// No description provided for @selectPhotos.
  ///
  /// In en, this message translates to:
  /// **'Select'**
  String get selectPhotos;

  /// No description provided for @photosSelected.
  ///
  /// In en, this message translates to:
  /// **'{count} selected'**
  String photosSelected(int count);

  /// No description provided for @photoSelectLimit.
  ///
  /// In en, this message translates to:
  /// **'Select up to {count} photos at a time.'**
  String photoSelectLimit(int count);

  /// No description provided for @viewTogether.
  ///
  /// In en, this message translates to:
  /// **'View together'**
  String get viewTogether;

  /// No description provided for @sharePhotos.
  ///
  /// In en, this message translates to:
  /// **'Share'**
  String get sharePhotos;

  /// No description provided for @preparingPhotos.
  ///
  /// In en, this message translates to:
  /// **'Preparing photos...'**
  String get preparingPhotos;

  /// No description provided for @sitePhoto.
  ///
  /// In en, this message translates to:
  /// **'Site photo'**
  String get sitePhoto;

  /// No description provided for @photosCount.
  ///
  /// In en, this message translates to:
  /// **'Photos ({count})'**
  String photosCount(int count);

  /// No description provided for @addSitePhotos.
  ///
  /// In en, this message translates to:
  /// **'Add site photos ({count}/{max})'**
  String addSitePhotos(int count, int max);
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
