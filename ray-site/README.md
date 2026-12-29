# Ray Site

Flutter app (Android, iOS) for Ray Infra site and office staff: GPS check-in/out with a stamped photo shared to WhatsApp, offline mode, history calendar with overtime, monthly PDF/CSV report, leave, daily site reports, material requests, safety incidents, announcements, in-app notifications, and team reporting for leaders and management. Available in English, Hindi and Gujarati.

## Hierarchy

Root > Management > Team leader > Team member (site); Office staff report to Management. HR sets each employee's tier and reports-to on the web Edit Employee page (Reporting Line card); stored as `Employee.tier` (`management`, `team_leader`, `team_member`, `office`) and `Employee.manager`. Rules live in `backend/src/services/hierarchyService.ts`.

| Tier | Sees and approves | Late marking |
| --- | --- | --- |
| Root / role level >= 80 | Everyone, including management | No |
| Management | Everyone except other management; decides material requests; posts announcements | No |
| Team leader | Direct reports only | No |
| Team member | Own records only | No (site hours vary) |
| Office | Own records only | Yes |

Nobody approves their own attendance, leave, material request or incident. Employees without a tier keep the department-permission rules.

## Features

| Feature | Notes |
| --- | --- |
| Sign in | Email + password. New staff tap "First time? Join Ray Site": the shared joining login (from HR), then find their own name (3+ letters; only the phone's last 4 digits are shown), set their own email and password, and wait for their reporting authority to approve. An account works only on the phone it joined from, and a phone holds one account; the team leader can reset it, and an administrator can let one account use any phone (web: User Management > user details > Allow Any Phone), meant for the App Store review login. Phone + SMS sign-in is built but turned off (`phoneLoginEnabled`, backend `PHONE_LOGIN_ENABLED`). |
| Check in / out | Best GPS fix within 20 s (rejected above ±150 m or on approximate location; a weak signal offers a manual request instead), optional project for the day's man-hours, site photo or selfie stamped on-device with the RAY logo. The stamped photo uploads to the ERP with the mark (JPEG, through the offline queue) and up to 5 more site photos can be added; the WhatsApp share stays an extra. If Android closes the app while the camera is open, the next launch finishes the mark. Night shifts can check out after midnight. |
| Offline mode | With no connection, or a server error, the mark is queued on the phone (per user) with its capture time and synced on launch, resume, pull-to-refresh or "Sync now"; marks go in order and photos never hold them back. The server accepts phone time only within 24 h: older marks are sent as a manual attendance request automatically, and any other refusal shows on Today with "Send as request" or "Discard". |
| Timesheet | Two parts. Hours: hours per project (and task) each day, submitted weekly and approved by the team leader; leaders see their team's weeks in Team > Work hours. Attendance: swipeable month calendar with holidays and weekly offs, month summary (hours, present, half day, leave, absent) and manual attendance request. |
| Month report | PDF or CSV (UTF-8 with BOM) of the month, shared from History. |
| Leave | Balance per leave type, apply (full or half day) with the server's working-day preview, cancel while pending or before it starts. |
| Daily site report | Follows the project's report template; weather, manpower by trade, equipment, materials, hindrances, BOQ-linked quantities, blockers. Today's report can be edited and past reports are under My reports. Stamped photos upload to the ERP. Drafts survive leaving the form. |
| Material requests | Items, quantities, needed-by date, urgency; management approves, rejects or marks fulfilled; the requester can cancel while pending and mark received. |
| Safety incidents | Category, severity, project, GPS location, up to 3 stamped photos uploaded to the ERP; the team leader or management acknowledges, investigates and resolves. High and critical are sent as urgent. |
| Announcements | Management posts to everyone or one team; team leaders post to their own team. |
| Notifications | In-app list and bell badge, polled every minute while the app is open and on resume; tapping one opens the matching screen. New items also raise a phone notification. With Firebase set up (see Release APK), push messages arrive while the app is closed and a tap opens the same screen; polling stays on as a fallback. Sign-out removes the phone's push token. |
| Reminders | Local notifications: "still checked in?" 9 h after your own check-in; optional check-in reminder on working days only (skips weekly offs, holidays and approved leave). |
| Team (leaders, management) | Dashboard, today board (who is in, on leave or off; mark or correct a member's attendance with a reason; reset a member's phone), month attendance grid, work hours, site reports feed. |
| Approvals | One hub for attendance (with check-in and site photos), timesheets, leave, materials, safety and new joiners, scoped by the hierarchy, with bulk approve and pending counts. |
| Delete my account | Profile & settings: asks for the account to be deleted (password needed) and can be cancelled until it is done. Someone with `users.delete` carries it out on the web (User Management > Pending Approval): sign-in details, phone link and sessions are erased; employment, pay, attendance and project records stay. |
| Language | English, हिन्दी, ગુજરાતી or phone language (Profile & settings). Stamps, captions and reports stay in English. |

## Run

```bash
flutter pub get
flutter run                                                         # Android emulator -> http://10.0.2.2:5000/api
flutter run --dart-define=API_BASE_URL=http://192.168.1.20:5000/api  # physical device / iOS simulator on your LAN
flutter build apk --profile --target-platform android-arm64 --dart-define=API_BASE_URL=http://<lan-ip>:5000/api
flutter test
```

Release builds default to the production API (HTTPS only); debug and profile builds allow plain HTTP to a local backend.

## Release APK

Release builds are signed with the key named in `android/key.properties`. That file and the `.jks` are gitignored; back both up, because phones only accept an update signed with the same key.

```bash
keytool -genkey -v -keystore <path>/ray-site-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias ray-site
```

`android/key.properties`:

```properties
storePassword=<keystore password>
keyPassword=<key password>
keyAlias=ray-site
storeFile=<absolute path to ray-site-release.jks>
publishToken=<the backend's APP_PUBLISH_TOKEN, for tool/publish_release.sh>
```

SMS sign-in needs the Firebase Android app values (a build without them sends the login code by email instead) (Firebase console > Project settings > Your apps) in `firebase_options.json` next to `pubspec.yaml` (gitignored):

```json
{
  "FIREBASE_API_KEY": "<api key>",
  "FIREBASE_APP_ID": "<app id>",
  "FIREBASE_MESSAGING_SENDER_ID": "<sender id>",
  "FIREBASE_PROJECT_ID": "<project id>"
}
```

Register the SHA-1 and SHA-256 of both the debug and the release key on that Firebase Android app (`keytool -list -v -keystore <path>/ray-site-release.jks -alias ray-site`), or Firebase rejects the SMS request.

```bash
flutter build apk --release --dart-define-from-file=firebase_options.json     # build/app/outputs/flutter-apk/app-release.apk
```

Push notifications use the same `firebase_options.json` (all four values; no `google-services.json`) and the same `--dart-define-from-file=firebase_options.json` build. The backend also needs `FIREBASE_SERVICE_ACCOUNT`: the JSON of a service-account key from the same Firebase project (Project settings > Service accounts > Generate new private key), on one line. Without either, the app and server behave as before and notifications arrive by polling while the app is open.

Bump `version` in `pubspec.yaml` (the `+N` build number) for every APK you hand out, or Android refuses the update.

## Release on Google Play

Play does not allow an app to install its own updates, so the Play build leaves the in-app updater out. Build the bundle with a build number that no other Android release has used:

```bash
RAY_SITE_STORE=play shorebird release android --build-number=<n>     # build/app/outputs/bundle/release/app-release.aab
```

When Play Console sets up app signing, upload the existing `ray-site-release.jks` key instead of letting Google create one. Otherwise phones with the APK cannot switch to the Play version without uninstalling. Dart-only patches go to each release separately: `shorebird patch android --release-version=<x.y.z+n>`.

## Release iOS

`.github/workflows/ios-release.yml` builds the signed app on a Mac runner and uploads it to App Store Connect, where it appears in TestFlight. Start it from GitHub > Actions > "Ray Site iOS release" > Run workflow, on `main`. Raise `version` in `pubspec.yaml` first: App Store Connect refuses a build number it already has. Submitting a build for review is done in App Store Connect.

Repository secrets it needs:

| Secret | Value |
| --- | --- |
| `IOS_CERTIFICATE_P12_BASE64`, `IOS_CERTIFICATE_PASSWORD` | Apple Distribution certificate with its private key, and the password of that file |
| `IOS_PROVISIONING_PROFILE_BASE64` | App Store profile for `com.kaizenith.raySite` |
| `APP_STORE_CONNECT_API_KEY_P8_BASE64`, `APP_STORE_CONNECT_KEY_ID`, `APP_STORE_CONNECT_ISSUER_ID` | App Store Connect API key |
| `SHOREBIRD_TOKEN` | API key from the Shorebird console |

The certificate and profile expire after a year. The iOS app does not use the in-app APK update; App Store releases replace it.

## Updates

Phones update without anyone handing out an APK, and nothing is forced:

- **Dart-only changes** (screens, logic, text): `shorebird patch android`. Phones download the patch in the background and run it the next time the app opens.
- **Full releases** (Android manifest, Kotlin, plugins, or anything a patch cannot carry): raise `version` in `pubspec.yaml`, then `tool/publish_release.sh "What changed"`. It builds with Shorebird and uploads the APKs to the backend (`/api/app-releases`); phones on an older build show "Update available" and install it with two taps, or choose Later (hidden for a day).

Both need `shorebird login` once. Publishing also needs `publishToken` in `android/key.properties`, equal to the backend's `APP_PUBLISH_TOKEN`. Releases must be built with Shorebird (the script does), or later patches cannot reach them.

## Backend endpoints used

| Endpoint | Purpose |
| --- | --- |
| `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout` | Session (refresh token sent as the `refreshToken` cookie) |
| `POST /auth/join/start`, `GET /auth/join/people?q`, `POST /auth/join/claim` | Joining: shared joining login, find your name, set your own login (`X-Device-Id` on every request locks the account to the phone; it comes from ANDROID_ID, so reinstalling the app keeps it) |
| `GET/POST/DELETE /auth/account-deletion/me` | Ask for the account to be deleted (`{ password }`), see or cancel the request |
| `GET /csrf/token`, `PUT /auth/change-password` | Change password |
| `GET /attendance/me?startDate&endDate` | Own records with locations, plus the server's attendance day |
| `POST /attendance/checkin`, `POST /attendance/checkout` | `{ location, capturedAt? }`; employee resolved from the session |
| `POST /attendance/request` | Manual request for a missed day |
| `GET /attendance/pending`, `PUT /attendance/:id/approve` | Attendance approvals |
| `POST /attendance/photo`, `POST /attendance/site-photos`, `GET /attendance/:id/photo/:kind`, `GET /attendance/:id/site-photos/:photoId` | Stamped check-in/out photo and extra site photos (Idempotency-Key = the mark) |
| `POST /attendance/team-mark`, `PUT /attendance/:id` | Leaders mark or correct a team member's day (goes to another reviewer) |
| `GET/PUT /timesheets/me/...`, `GET /timesheets/team/weeks`, `POST /timesheets/team/weeks/:id/decide` | Timesheets |
| `GET /auth/join/claims`, `POST /auth/join/claims/:userId/decide`, `POST /auth/devices/:employeeId/reset` | New joiners and phone reset |
| `GET /leaves/me/balance`, `GET /leaves/me/preview`, `PUT /leaves/:id/cancel`, `GET /organization/holidays/calendar` | Leave balance, day preview, cancel; holidays and weekly offs |
| `GET /projects/:projectId/report-template`, `PUT /projects/:projectId/reports/:reportId`, `POST /projects/:projectId/reports/:reportId/photos` | Report template, edit, photos |
| `GET /attendance/team-today` | Today board |
| `GET /leaves/me`, `POST /leaves`, `GET /leaves/pending`, `PUT /leaves/:id/status` | Own leaves, apply, leave approvals |
| `GET /projects`, `POST /projects/:projectId/reports` | Daily site report |
| `GET /team-reports/me` | Tier, reports-to and which tabs to show |
| `GET /team-reports/dashboard`, `/timesheet?month`, `/site-reports` | Team reporting |
| `POST /material-requests`, `GET /material-requests/mine`, `GET /material-requests`, `PUT /material-requests/:id/decision` | Material requests |
| `POST /incidents`, `GET /incidents/mine`, `GET /incidents`, `PUT /incidents/:id/status` | Safety incidents |
| `GET /announcements`, `GET /announcements/teams`, `POST /announcements`, `DELETE /announcements/:id` | Announcements |
| `GET /notifications`, `GET /notifications/unread-count`, `PATCH /notifications/:id/read`, `PATCH /notifications/mark-all-read` | Notifications |
| `POST /push/token`, `DELETE /push/token` | Register or remove this phone's push token |

The employee's department needs `attendance.mark` (check-in, requests), `leaves.apply` and `projects.view`. Attendance days use the backend's `APP_TIMEZONE` (default `Asia/Kolkata`); office staff are marked late from their Organization timings (web: Organization > Work schedule).

## Permissions

- Android: `INTERNET`, `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `RECEIVE_BOOT_COMPLETED` (restore reminders after reboot), `REQUEST_INSTALL_PACKAGES` (hand a downloaded update to the installer), `POST_NOTIFICATIONS` (from the notifications plugin). The camera opens through the system camera app, so no `CAMERA` permission.
- iOS: `NSLocationWhenInUseUsageDescription`, `NSCameraUsageDescription`, `NSPhotoLibraryAddUsageDescription`, `NSPhotoLibraryUsageDescription` (required because the camera plugin links the photo library; the app does not read it).

## Translations

Strings live in `lib/l10n/app_{en,hi,gu}.arb` (generated with `flutter gen-l10n`). The Hindi and Gujarati text should be reviewed by a native speaker before release.
