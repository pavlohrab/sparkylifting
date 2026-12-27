/* global jest */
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
jest.mock("@gorhom/bottom-sheet", () => ({
  __esModule: true,
  ...require("@gorhom/bottom-sheet/mock"),
}));
