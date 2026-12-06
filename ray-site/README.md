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
| Sign in | Mobile number + SMS code (Firebase Phone Auth; Android can read the SMS by itself), or a code emailed to the account when the SMS does not arrive. Email + password still works. HR sets each user's login phone on the web (Users > Edit). |
| Check in / out | Best GPS fix within 20 s (rejected above ±150 m or when the phone is on approximate location), site photo or selfie stamped on-device, share sheet for the WhatsApp group. Photos are never uploaded. |
| Offline mode | With no connection the mark is queued on the phone (per user) with its capture time and synced on launch, resume, pull-to-refresh or "Sync now". The server accepts phone time only within 24 h and flags the record `capturedOffline`. |
| History | Swipeable month calendar (hours per day, status, approved leave, pending/offline marks, Sundays, today) with day details inline, or list; month summary including overtime (hours beyond 9 per day); manual attendance request. |
| Month report | PDF or CSV (UTF-8 with BOM) of the month, shared from History. |
| Leave | Own requests and apply for leave. No balance is shown to employees (HR sets allowances). |
| Daily site report | Project, work items (category, hours), blockers, next steps, notes; optional stamped site photo shared with a report summary. |
| Material requests | Items, quantities, needed-by date, urgency; management approves, rejects or marks fulfilled. |
| Safety incidents | Category, severity, GPS location, optional stamped photo; the team leader or management acknowledges and resolves. High and critical are sent as urgent. |
| Announcements | Management posts to everyone or one team leader's team. |
| Notifications | In-app list and bell badge, polled every minute and on resume; new items also raise a phone notification. |
| Reminders | Local notifications: "still checked in?" 9 h after your own check-in; optional daily check-in reminder at a chosen time. |
| Team (leaders, management) | Dashboard (today, month presence trend, hours, overtime, pending work), today board (tap a location to open Maps), month timesheet grid with CSV export, site reports feed. |
| Approvals | One hub for attendance, leave, materials and safety, scoped by the hierarchy. |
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

Bump `version` in `pubspec.yaml` (the `+N` build number) for every APK you hand out, or Android refuses the update.

## Backend endpoints used

| Endpoint | Purpose |
| --- | --- |
| `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout` | Session (refresh token sent as the `refreshToken` cookie) |
| `POST /auth/login/phone`, `POST /auth/otp/email/request`, `POST /auth/otp/email/verify` | Phone + OTP sign-in (Firebase ID token), email-code fallback |
| `GET /csrf/token`, `PUT /auth/change-password` | Change password |
| `GET /attendance/me?startDate&endDate` | Own records with locations, plus the server's attendance day |
| `POST /attendance/checkin`, `POST /attendance/checkout` | `{ location, capturedAt? }`; employee resolved from the session |
| `POST /attendance/request` | Manual request for a missed day |
| `GET /attendance/pending`, `PUT /attendance/:id/approve` | Attendance approvals |
| `GET /attendance/team-today` | Today board |
| `GET /leaves/me`, `POST /leaves`, `GET /leaves/pending`, `PUT /leaves/:id/status` | Own leaves, apply, leave approvals |
| `GET /projects`, `POST /projects/:projectId/reports` | Daily site report |
| `GET /team-reports/me` | Tier, reports-to and which tabs to show |
| `GET /team-reports/dashboard`, `/timesheet?month`, `/site-reports` | Team reporting |
| `POST /material-requests`, `GET /material-requests/mine`, `GET /material-requests`, `PUT /material-requests/:id/decision` | Material requests |
| `POST /incidents`, `GET /incidents/mine`, `GET /incidents`, `PUT /incidents/:id/status` | Safety incidents |
| `GET /announcements`, `GET /announcements/teams`, `POST /announcements`, `DELETE /announcements/:id` | Announcements |
| `GET /notifications`, `GET /notifications/unread-count`, `PATCH /notifications/:id/read`, `PATCH /notifications/mark-all-read` | Notifications |

The employee's department needs `attendance.mark` (check-in, requests), `leaves.apply` and `projects.view`. Attendance days use the backend's `APP_TIMEZONE` (default `Asia/Kolkata`); office staff are marked late from their Organization timings (web: Organization > Work schedule).

Push notifications while the app is closed need Firebase Cloud Messaging (a Firebase project, `google-services.json`, APNs key); until then notifications arrive when the app is opened or resumed.

## Permissions

- Android: `INTERNET`, `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `RECEIVE_BOOT_COMPLETED` (restore reminders after reboot), `POST_NOTIFICATIONS` (from the notifications plugin). The camera opens through the system camera app, so no `CAMERA` permission.
- iOS: `NSLocationWhenInUseUsageDescription`, `NSCameraUsageDescription`, `NSPhotoLibraryAddUsageDescription`.

## Translations

Strings live in `lib/l10n/app_{en,hi,gu}.arb` (generated with `flutter gen-l10n`). The Hindi and Gujarati text should be reviewed by a native speaker before release.
