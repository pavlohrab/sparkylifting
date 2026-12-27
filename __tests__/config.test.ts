import { getConfig } from "expo/config";
import { dirname } from "path";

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
