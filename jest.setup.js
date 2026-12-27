/* global jest */
require("react-native-gesture-handler/jestSetup");
jest.mock("react-native-worklets", () => require("react-native-worklets/src/mock"));
// Its real start needs native code, and the mock below loads it.
jest.mock("react-native-reanimated/src/initializers", () => ({ initializeReanimatedModule() {} }));
// Both mocks need __esModule, or the default import is the whole module.
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  ...require("react-native-reanimated/mock"),
}));
jest.mock("@gorhom/bottom-sheet", () => ({
  __esModule: true,
  ...require("@gorhom/bottom-sheet/mock"),
}));
