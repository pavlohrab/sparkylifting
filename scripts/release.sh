#!/usr/bin/env bash
# Builds the signed APK with the key in ~/.config/sparkylifting.
# ABIS=x86_64 builds it for the emulator.
set -euo pipefail
cd "$(dirname "$0")/.."

# Git ignores the media, so a fresh clone has none and Metro could not bundle the app.
if [ ! -f src/catalog/mediaFiles.ts ] || [ ! -d assets/a ] || [ ! -d assets/t ]; then
  echo "The exercise media are missing. Run node scripts/build-media.mjs." >&2
  exit 1
fi

signing_dir="$HOME/.config/sparkylifting"
# Without the key Gradle signs with the debug key, and a phone that has the app
# refuses that APK as an update.
for file in release.keystore release.password; do
  if [ ! -r "$signing_dir/$file" ]; then
    echo "Missing $signing_dir/$file" >&2
    exit 1
  fi
done

export NODE_ENV=production
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export SPARKYLIFTING_STORE_FILE="$signing_dir/release.keystore"
SPARKYLIFTING_STORE_PASSWORD="$(cat "$signing_dir/release.password")"
export SPARKYLIFTING_STORE_PASSWORD

pnpm exec expo prebuild --platform android --clean --no-install
cd android
./gradlew :app:assembleRelease --max-workers=4 -PreactNativeArchitectures="${ABIS:-arm64-v8a}"
echo "APK: $PWD/app/build/outputs/apk/release/app-release.apk"
