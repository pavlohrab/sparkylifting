import type { ExpoConfig } from "expo/config";

import { version } from "./package.json";

/** The number by which Android tells that an APK is newer, so each version needs a higher one. */
export function versionCodeOf(version: string): number {
  const found = /^(\d+)\.(\d{1,2})\.(\d{1,2})$/.exec(version);
  const code = found
    ? Number(found[1]) * 10_000 + Number(found[2]) * 100 + Number(found[3])
    : 0;
  if (code === 0) {
    throw new Error(
      `The version ${version} in package.json has to be like 1.2.3, with numbers up to 99 after the first.`,
    );
  }
  return code;
}

const MISSING = [
  "com.google.firebase.messaging.FirebaseMessaging",
  "com.google.firebase.messaging.FirebaseMessagingService",
  "com.google.firebase.messaging.RemoteMessage",
  "com.google.firebase.messaging.RemoteMessage$Notification",
  "com.google.android.gms.tasks.OnCompleteListener",
  "com.google.android.gms.tasks.Task",
  "com.android.installreferrer.api.InstallReferrerClient",
  "com.android.installreferrer.api.InstallReferrerClient$Builder",
  "com.android.installreferrer.api.InstallReferrerStateListener",
  "com.android.installreferrer.api.ReferrerDetails",
];

const config: ExpoConfig = {
  name: "SparkyLifting",
  slug: "sparkylifting",
  version,
  platforms: ["android"],
  scheme: "sparkylifting",
  // The pictures come from scripts/build-icon.mjs.
  icon: "./assets/icon/icon.png",
  android: {
    package: "app.sparkylifting",
    versionCode: versionCodeOf(version),
    allowBackup: false,
    // Lets the rest notification come on the second without a question. Google Play keeps
    // USE_EXACT_ALARM for clock, timer and calendar apps. Up to Android 12, withExactAlarm.
    // The health permissions are for Health Connect: to write our workouts and their distance, and
    // to read workouts, so that none is written twice.
    permissions: [
      "android.permission.USE_EXACT_ALARM",
      "android.permission.health.READ_EXERCISE",
      "android.permission.health.WRITE_EXERCISE",
      "android.permission.health.WRITE_DISTANCE",
    ],
    adaptiveIcon: {
      foregroundImage: "./assets/icon/foreground.png",
      monochromeImage: "./assets/icon/monochrome.png",
      backgroundColor: "#a9d8ef",
    },
    // Expo's template asks for the first three.
    blockedPermissions: [
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.SYSTEM_ALERT_WINDOW",
      // expo-notifications brings these for the number on the app's icon, which we don't show.
      "com.sec.android.provider.badge.permission.READ",
      "com.sec.android.provider.badge.permission.WRITE",
      "com.htc.launcher.permission.READ_SETTINGS",
      "com.htc.launcher.permission.UPDATE_SHORTCUT",
      "com.sonyericsson.home.permission.BROADCAST_BADGE",
      "com.sonymobile.home.permission.PROVIDER_INSERT_BADGE",
      "com.anddoes.launcher.permission.UPDATE_COUNT",
      "com.majeur.launcher.permission.UPDATE_BADGE",
      "com.huawei.android.launcher.permission.CHANGE_BADGE",
      "com.huawei.android.launcher.permission.READ_SETTINGS",
      "com.huawei.android.launcher.permission.WRITE_SETTINGS",
      "android.permission.READ_APP_BADGE",
      "com.oppo.launcher.permission.READ_SETTINGS",
      "com.oppo.launcher.permission.WRITE_SETTINGS",
      "me.everything.badger.permission.BADGE_COUNT_READ",
      "me.everything.badger.permission.BADGE_COUNT_WRITE",
      // And this one for messages from a server. Our notification comes from the phone.
      "com.google.android.c2dm.permission.RECEIVE",
      // expo-network has this one for the IP address, which we don't ask for.
      "android.permission.ACCESS_WIFI_STATE",
      // And expo-secure-store these for a fingerprint. We don't lock the key behind one.
      "android.permission.USE_BIOMETRIC",
      "android.permission.USE_FINGERPRINT",
    ],
  },
  plugins: [
    [
      "expo-build-properties",
      {
        android: {
          minSdkVersion: 28,
          // R8 removes the Android code that nobody calls. The libraries bring their own rules for
          // what it must keep.
          enableMinifyInReleaseBuilds: true,
          // withoutFirebase leaves these out, and only code that we never call uses them. By name,
          // so that R8 still stops when a new version of a library needs another one.
          extraProguardRules: MISSING.map((name) => `-dontwarn ${name}`).join("\n"),
          // Unused pictures and texts are at most 2 MB, and Android finds ours only by name.
          enableShrinkResourcesInReleaseBuilds: false,
        },
      },
    ],
    [
      "expo-font",
      {
        fonts: [
          "./assets/fonts/HankenGrotesk-Medium.ttf",
          "./assets/fonts/HankenGrotesk-SemiBold.ttf",
          "./assets/fonts/HankenGrotesk-Bold.ttf",
        ],
      },
    ],
    // Else Android puts a gray strip behind three buttons.
    ["expo-navigation-bar", { enforceContrast: false }],
    // Lets Android open the app from the permissions of Health Connect.
    "react-native-health-connect",
    "./plugins/withoutFirebase",
    // Without a picture in one color, Android shows a gray square.
    ["expo-notifications", { icon: "./assets/icon/monochrome.png" }],
    [
      "expo-splash-screen",
      {
        image: "./assets/icon/splash.png",
        imageWidth: 200,
        backgroundColor: "#ffffff",
        dark: { image: "./assets/icon/splash-dark.png", backgroundColor: "#0c1e2b" },
      },
    ],
    "./plugins/withExactAlarm",
    "./plugins/withNetworkSecurityConfig",
    "./plugins/withReleaseSigning",
  ],
  experiments: { reactCompiler: true },
};

export default config;
