#!/usr/bin/env bash
# Publishes a full Ray Site release. Phones on an older build show "Update available" and install
# it with two taps; nothing is forced.
#
#   1. Raise `version:` in pubspec.yaml, both the name and the +build number.
#   2. tool/publish_release.sh "What changed"
#
# It builds with Shorebird, so later patches can reach this release, then uploads the APKs to the
# server. Needs `shorebird login` once and publishToken in android/key.properties.
#
# Dart-only changes need no release: `shorebird patch android` reaches phones silently, the next
# time the app opens. A new release is needed for Android changes (manifest, Kotlin, plugins).
set -euo pipefail
cd "$(dirname "$0")/.."

notes="${1:-}"
api="${RAY_SITE_API:-https://api.rayinfra.in/api}"
shorebird="${SHOREBIRD:-shorebird}"
out=build/app/outputs/flutter-apk

token="$(grep -E '^publishToken=' android/key.properties | cut -d= -f2- | tr -d '\r')"
if [ -z "$token" ]; then
  echo "publishToken is missing from android/key.properties" >&2
  exit 1
fi

full="$(grep -E '^version: ' pubspec.yaml | awk '{print $2}' | tr -d '\r')"
version="${full%%+*}"
build="${full##*+}"
echo "Releasing Ray Site $version (build $build)"

# Only this build's APK may be uploaded
rm -f "$out"/*.apk
# One universal APK: Shorebird also builds an app bundle, which cannot be split per CPU type
"$shorebird" release android --artifact apk

if [ ! -f "$out/app-release.apk" ]; then
  echo "No APK was built in $out" >&2
  exit 1
fi
files=(-F "universal=@$out/app-release.apk")

curl --fail-with-body -sS -X POST "$api/app-releases/ray-site" \
  -H "X-Publish-Token: $token" \
  --form-string "version=$version" \
  --form-string "build=$build" \
  --form-string "notes=$notes" \
  "${files[@]}"
echo
echo "Published. Phones on an older build will offer the update."
