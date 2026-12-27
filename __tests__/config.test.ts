import { getConfig } from "expo/config";
import { dirname } from "path";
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

test("the permissions that Expo's template asks for and we don't need are blocked", () => {
  expect(exp.android?.blockedPermissions).toEqual([
    "android.permission.READ_EXTERNAL_STORAGE",
    "android.permission.WRITE_EXTERNAL_STORAGE",
    "android.permission.SYSTEM_ALERT_WINDOW",
  ]);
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
    "eslint",
    "eslint-config-expo",
    "jest",
    "jest-expo",
    "prettier", // one layout for all files, which format:check holds
    "react-test-renderer",
    "typescript",
  ]);
});
