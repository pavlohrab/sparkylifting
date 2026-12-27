import { getStateFromPath } from "@react-navigation/native";
import { LINKING } from "../src/navigation";

test("the address of the workout opens it above the tabs, so Back leads to them", () => {
  expect(LINKING.prefixes).toEqual(["sparkylifting://"]);
  const state = getStateFromPath("workout", LINKING.config);
  expect(state?.routes.map((route) => route.name)).toEqual(["Tabs", "Workout"]);
});
