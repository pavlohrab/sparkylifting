import { getConfig } from "expo/config";
import { existsSync, readFileSync } from "fs";
import { dirname, join } from "path";
import withExactAlarm from "../plugins/withExactAlarm";
import withoutFirebase from "../plugins/withoutFirebase";
import withReleaseSigning from "../plugins/withReleaseSigning";

const root = dirname(__dirname);
const { exp, pkg } = getConfig(root);

test("the app id stays the same, or phones see an update as another app", () => {
  expect(exp.android?.package).toBe("app.sparkylifting");
});

test("the app runs on Android 9 and later", () => {
  const buildProperties = exp.plugins?.find(([name]) => name === "expo-build-properties");
  expect(buildProperties?.[1]).toMatchObject({ android: { minSdkVersion: 28 } });
});

test("Android keeps no backup of the training data", () => {
  expect(exp.android?.allowBackup).toBe(false);
});

test("R8 removes the code that nobody calls, and no picture is removed with it", () => {
  const buildProperties = exp.plugins?.find(([name]) => name === "expo-build-properties");
  expect(buildProperties?.[1]).toMatchObject({
    android: { enableMinifyInReleaseBuilds: true, enableShrinkResourcesInReleaseBuilds: false },
  });
});

test("the permissions that we don't need are blocked, and no others", () => {
  expect(exp.android?.blockedPermissions).toEqual([
    "android.permission.READ_EXTERNAL_STORAGE",
    "android.permission.WRITE_EXTERNAL_STORAGE",
    "android.permission.SYSTEM_ALERT_WINDOW",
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
    "com.google.android.c2dm.permission.RECEIVE",
    "android.permission.ACCESS_WIFI_STATE",
    "android.permission.USE_BIOMETRIC",
    "android.permission.USE_FINGERPRINT",
  ]);
});

const HEALTH = [
  "android.permission.health.READ_EXERCISE",
  "android.permission.health.WRITE_EXERCISE",
  "android.permission.health.WRITE_DISTANCE",
];

// The exact alarm lets the rest notification come on the second without a question (ruling 98).
test("the app asks for the exact alarm and for workouts in Health Connect, and no more", () => {
  expect(exp.android?.permissions).toEqual(["android.permission.USE_EXACT_ALARM", ...HEALTH]);
});

test("up to Android 12 the exact alarm is the one that the person allows", async () => {
  expect(exp.plugins).toContain("./plugins/withExactAlarm");
  const mod = withExactAlarm({ name: "a", slug: "a" }) as any;
  const result = await mod.mods.android.manifest({
    ...mod,
    modRequest: {},
    modResults: { manifest: { $: {} } },
  });
  expect(result.modResults.manifest["uses-permission"]).toEqual([
    {
      $: {
        "android:name": "android.permission.SCHEDULE_EXACT_ALARM",
        "android:maxSdkVersion": "32",
      },
    },
  ]);
});

test("the APK may have both permissions for the exact alarm", () => {
  const { permissions } = JSON.parse(readFileSync(join(root, "scripts/apk-allowed.json"), "utf8"));
  expect(permissions.filter((name: string) => name.includes("_EXACT_ALARM"))).toEqual([
    "android.permission.SCHEDULE_EXACT_ALARM",
    "android.permission.USE_EXACT_ALARM",
  ]);
});

test("the APK may have these health permissions, and no other one", () => {
  const { permissions } = JSON.parse(readFileSync(join(root, "scripts/apk-allowed.json"), "utf8"));
  expect(permissions.filter((name: string) => name.includes(".health."))).toEqual(HEALTH);
});

test("Android knows the app as one that shares workouts with Health Connect", () => {
  expect(exp.plugins?.map((plugin) => [plugin].flat()[0])).toContain("react-native-health-connect");
});

test("the notification has a picture of its own", () => {
  expect(exp.plugins).toContainEqual([
    "expo-notifications",
    { icon: "./assets/icon/notification.png" },
  ]);
});

test("the APK is built without Firebase and without the referrer of the Play Store", async () => {
  const mod = withoutFirebase({ name: "a", slug: "a" }) as any;
  const result = await mod.mods.android.appBuildGradle({
    ...mod,
    modRequest: {},
    modResults: { language: "groovy", contents: TEMPLATE },
  });
  const excluded = [...result.modResults.contents.matchAll(/^ {4}exclude group: '(.+)'$/gm)];
  expect(excluded.map(([, group]) => group)).toEqual([
    "com.google.firebase",
    "com.android.installreferrer",
  ]);
});

test("Android doesn't know the service for messages, which can't run without Firebase", async () => {
  const mod = withoutFirebase({ name: "a", slug: "a" }) as any;
  const icon = "expo.modules.notifications.default_notification_icon";
  const names = ["com.google.firebase.messaging.default_notification_icon", icon];
  const application = {
    $: { "android:name": ".MainApplication" },
    "meta-data": names.map((name) => ({ $: { "android:name": name } })),
  };
  const result = await mod.mods.android.manifest({
    ...mod,
    modRequest: {},
    modResults: { manifest: { $: {}, application: [application] } },
  });
  const { manifest } = result.modResults;
  expect(manifest.$["xmlns:tools"]).toBe("http://schemas.android.com/tools");
  expect(manifest.application[0].service).toEqual([
    {
      $: {
        "android:name": "expo.modules.notifications.service.ExpoFirebaseMessagingService",
        "tools:node": "remove",
      },
    },
  ]);
  expect(manifest.application[0]["meta-data"]).toEqual([{ $: { "android:name": icon } }]);
});

test("our plugin changes the manifest after expo-notifications, so it stands before it", () => {
  const names = exp.plugins?.map((plugin) => [plugin].flat()[0]) ?? [];
  expect(names).toContain("./plugins/withoutFirebase");
  expect(names.indexOf("./plugins/withoutFirebase")).toBeLessThan(
    names.indexOf("expo-notifications"),
  );
});

const FONTS = [
  "./assets/fonts/HankenGrotesk-Medium.ttf",
  "./assets/fonts/HankenGrotesk-SemiBold.ttf",
  "./assets/fonts/HankenGrotesk-Bold.ttf",
];

// Else Android puts a gray strip behind three buttons.
test("the bar with the buttons of the phone has no background of its own", () => {
  expect(exp.plugins).toContainEqual(["expo-navigation-bar", { enforceContrast: false }]);
});

test("the fonts are in the APK", () => {
  const font = exp.plugins?.find(([name]) => name === "expo-font");
  expect(font?.[1]).toEqual({ fonts: FONTS });
});

test.each(FONTS)("%s exists", (path) => {
  expect(existsSync(join(root, path))).toBe(true);
});

test("the workout notification can open the app", () => {
  expect(exp.scheme).toBe("sparkylifting");
});

const ICONS = ["icon", "foreground", "monochrome", "splash", "splash-dark"].map(
  (name) => `./assets/icon/${name}.png`,
);
const [ICON, FOREGROUND, MONOCHROME, SPLASH, SPLASH_DARK] = ICONS;

test("the app has its own icon", () => {
  expect(exp.icon).toBe(ICON);
  expect(exp.android?.adaptiveIcon).toEqual({
    foregroundImage: FOREGROUND,
    monochromeImage: MONOCHROME,
    backgroundColor: "#a9d8ef",
  });
});

test("the app has its own splash screen, light and dark", () => {
  expect(exp.plugins).toContainEqual([
    "expo-splash-screen",
    {
      image: SPLASH,
      imageWidth: 200,
      backgroundColor: "#ffffff",
      dark: { image: SPLASH_DARK, backgroundColor: "#0c1e2b" },
    },
  ]);
});

test.each(ICONS)("%s is a PNG of 1024 × 1024", (path) => {
  const png = readFileSync(join(root, path));
  expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1024, 1024]);
});

// The end of the build.gradle that Expo writes.
const TEMPLATE = `
android {
    buildTypes {
        release {
            signingConfig signingConfigs.debug
        }
    }
}
`;

/** The key that the release build ends up with. */
async function releaseKey(hasVariables: boolean) {
  const mod = withReleaseSigning({ name: "a", slug: "a" }) as any;
  const result = await mod.mods.android.appBuildGradle({
    ...mod,
    modRequest: {},
    modResults: { language: "groovy", contents: TEMPLATE },
  });
  const added = result.modResults.contents.slice(TEMPLATE.length);
  const [, withThem, without = ""] = added.match(
    /if \(System.getenv\('SPARKYLIFTING_STORE_FILE'\)\) \{\n([\s\S]*?)\n\}(?: else \{\n([\s\S]*?)\n\})?\n$/,
  )!;
  const gradle = TEMPLATE + (hasVariables ? withThem : without);
  return [...gradle.matchAll(/signingConfig(?: =)? (\S+)/g)].at(-1)?.[1];
}

test("a release build with our variables is signed with our key", async () => {
  expect(await releaseKey(true)).toBe("android.signingConfigs.release");
});

test("a release build without them is not signed, so never with the debug key", async () => {
  expect(await releaseKey(false)).toBe("null");
});

test("every library is one that we chose", () => {
  expect(Object.keys(pkg.dependencies ?? {})).toEqual([
    "@react-navigation/bottom-tabs",
    "@react-navigation/native",
    "@react-navigation/native-stack",
    "expo",
    "expo-asset",
    "expo-build-properties",
    "expo-crypto",
    "expo-document-picker",
    "expo-file-system",
    "expo-font",
    "expo-haptics",
    "expo-image",
    "expo-keep-awake",
    "expo-navigation-bar",
    "expo-network",
    "expo-notifications",
    "expo-secure-store",
    "expo-sharing",
    "expo-splash-screen",
    "expo-sqlite",
    "react",
    "react-native",
    "react-native-gesture-handler",
    "react-native-health-connect",
    "react-native-reanimated",
    "react-native-safe-area-context",
    "react-native-screens",
    "react-native-svg",
    "react-native-worklets",
    "zod",
    "zustand",
  ]);
});

// Expo links the native code of these too.
test("every development library is one that we chose", () => {
  expect(Object.keys(pkg.devDependencies ?? {})).toEqual([
    "@react-native/jest-preset",
    "@testing-library/react-native",
    "@types/jest",
    "@types/node",
    "@types/react",
    "babel-preset-expo", // Jest reads the .mjs scripts with it
    "eslint",
    "eslint-config-expo",
    "jest",
    "jest-expo",
    "prettier", // one layout, and 3.10.1 exactly, which the catalog scripts need
    "react-test-renderer",
    "typescript",
  ]);
});
