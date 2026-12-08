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

# Only this build's APKs may be uploaded
rm -f "$out"/*.apk
"$shorebird" release android --artifact apk -- --split-per-abi

files=()
for abi in arm64-v8a armeabi-v7a x86_64; do
  if [ -f "$out/app-$abi-release.apk" ]; then files+=(-F "$abi=@$out/app-$abi-release.apk"); fi
done
if [ -f "$out/app-release.apk" ]; then files+=(-F "universal=@$out/app-release.apk"); fi
if [ ${#files[@]} -eq 0 ]; then
  echo "No APK was built in $out" >&2
  exit 1
fi

curl --fail-with-body -sS -X POST "$api/app-releases/ray-site" \
  -H "X-Publish-Token: $token" \
  --form-string "version=$version" \
  --form-string "build=$build" \
  --form-string "notes=$notes" \
  "${files[@]}"
echo
echo "Published. Phones on an older build will offer the update."
