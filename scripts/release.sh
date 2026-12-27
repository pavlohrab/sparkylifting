#!/usr/bin/env bash
# Builds the signed APK with the key in ~/.config/sparkylifting.
# ABIS=x86_64 builds it for the emulator.
set -euo pipefail
cd "$(dirname "$0")/.."

need() {
  echo "$1" >&2
  exit 1
}
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
# keytool comes with Java, and the build and the check of the key need both.
command -v "${JAVA_HOME:+$JAVA_HOME/bin/}keytool" > /dev/null ||
  need "Missing Java${JAVA_HOME:+ in $JAVA_HOME}. Install JDK 17 or set JAVA_HOME."
command -v node > /dev/null || need "Missing Node.js. Install Node.js 24."
[ -d "$ANDROID_HOME" ] ||
  need "Missing the Android SDK in $ANDROID_HOME. Install it or set ANDROID_HOME."

# Git ignores the media, so a fresh clone has none and Metro could not bundle the app.
if [ ! -f src/catalog/mediaFiles.ts ] || [ ! -d assets/a ] || [ ! -d assets/t ]; then
  echo "The exercise media are missing. Run node scripts/build-media.mjs." >&2
  exit 1
fi

signing_dir="$HOME/.config/sparkylifting"
# Without the key Gradle makes an APK that is not signed, and no phone installs it.
keystore="$signing_dir/release.keystore"
if [ ! -r "$keystore" ]; then
  echo "Missing $keystore. To make a key, run:" >&2
  need "mkdir -p -m 700 \"$signing_dir\" && keytool -genkeypair -keystore \"$keystore\" -alias sparkylifting -keyalg RSA -keysize 2048 -validity 10000"
fi
[ -r "$signing_dir/release.password" ] ||
  need "Missing $signing_dir/release.password. Put only the password of the key in it."

export NODE_ENV=production
export SPARKYLIFTING_STORE_FILE="$keystore"
SPARKYLIFTING_STORE_PASSWORD="$(cat "$signing_dir/release.password")"
export SPARKYLIFTING_STORE_PASSWORD

# The check after the build refuses another certificate, so ask for this one before the build.
# keytool takes the password from the environment, where ps does not show it.
# keytool prints its errors on stdout, so the certificate goes to a file and they stay apart.
exported="$(mktemp)"
trap 'rm -f "$exported"' EXIT
if ! said="$("${JAVA_HOME:+$JAVA_HOME/bin/}keytool" -exportcert -alias sparkylifting \
  -keystore "$SPARKYLIFTING_STORE_FILE" -storepass:env SPARKYLIFTING_STORE_PASSWORD \
  -file "$exported" 2>&1)"; then
  echo "$said" >&2
  echo "keytool can't read the key in $SPARKYLIFTING_STORE_FILE" >&2
  exit 1
fi
certificate="$(sha256sum < "$exported")"
certificate="${certificate%% *}"
if [ "$certificate" != "$(node -p 'require("./scripts/apk-allowed.json").certificate')" ]; then
  echo "The key has another certificate, $certificate." >&2
  echo 'To build with your own key, put it into "certificate" in scripts/apk-allowed.json.' >&2
  exit 1
fi

pnpm exec expo prebuild --platform android --clean --no-install
cd android
./gradlew :app:assembleRelease --max-workers=4 -PreactNativeArchitectures="${ABIS:-arm64-v8a}"
apk="$PWD/app/build/outputs/apk/release/app-release.apk"
node ../scripts/check-apk.mjs "$apk"
echo "APK: $apk"
