import { getConfig } from "expo/config";
import { existsSync } from "fs";
import { dirname, join } from "path";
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
  ]);
});

// expo-notifications brings these for the number on the app's icon, which we don't show.
test("the permissions for icon badges are blocked", () => {
  expect(exp.android?.blockedPermissions).toEqual(
    expect.arrayContaining([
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
    ]),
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
    "@gorhom/bottom-sheet",
    "@react-navigation/bottom-tabs",
    "@react-navigation/native",
    "@react-navigation/native-stack",
    "expo",
    "expo-asset",
    "expo-build-properties",
    "expo-crypto",
    "expo-file-system",
    "expo-font",
    "expo-haptics",
    "expo-image",
    "expo-keep-awake",
    "expo-navigation-bar",
    "expo-splash-screen",
    "expo-sqlite",
    "react",
    "react-native",
    "react-native-gesture-handler",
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
