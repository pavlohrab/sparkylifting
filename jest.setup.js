/* global jest, __dirname */
require("react-native-gesture-handler/jestSetup");
jest.mock("react-native-worklets", () => require("react-native-worklets/src/mock"));
// Its real start needs native code, and the mock below loads it.
jest.mock("react-native-reanimated/src/initializers", () => ({ initializeReanimatedModule() {} }));
// Both mocks need __esModule, or the default import is the whole module.
jest.mock("react-native-reanimated", () => {
  const { useRef } = require("react");
  const mock = require("react-native-reanimated/mock");
  return {
    __esModule: true,
    ...mock,
    // The one of the mock starts again at each render.
    useSharedValue(first) {
      const kept = useRef(null);
      kept.current ??= mock.useSharedValue(first);
      return kept.current;
    },
  };
});
jest.mock(
  "react-native-safe-area-context",
  () => require("react-native-safe-area-context/jest/mock").default,
);
// Its real code needs native code. Nobody has been asked for the permission yet.
jest.mock("expo-notifications", () => {
  const answer = { granted: false, canAskAgain: true };
  return {
    AndroidImportance: { HIGH: 4 },
    SchedulableTriggerInputTypes: { DATE: "date" },
    setNotificationChannelAsync: jest.fn(async () => null),
    getPermissionsAsync: jest.fn(async () => answer),
    requestPermissionsAsync: jest.fn(async () => answer),
    scheduleNotificationAsync: jest.fn(async ({ identifier }) => identifier),
    cancelScheduledNotificationAsync: jest.fn(async () => {}),
    getAllScheduledNotificationsAsync: jest.fn(async () => []),
    getPresentedNotificationsAsync: jest.fn(async () => []),
    dismissNotificationAsync: jest.fn(async () => {}),
    getExactAlarmPermissionsAsync: jest.fn(async () => answer),
    requestExactAlarmPermissionsAsync: jest.fn(async () => answer),
    setNotificationHandler: jest.fn(),
    addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
    getLastNotificationResponse: jest.fn(() => null),
    clearLastNotificationResponse: jest.fn(),
  };
});
// Git ignores the exercise media, so a fresh clone and GitHub test without them.
if (!require("fs").existsSync(require("path").join(__dirname, "src/catalog/mediaFiles.ts")))
  jest.mock("./src/catalog/mediaFiles", () => ({ ANIMATIONS: {}, STILLS: {} }), { virtual: true });
