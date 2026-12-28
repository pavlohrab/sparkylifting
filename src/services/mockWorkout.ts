import type { BodyServices } from "./bodyTypes";
import { liveWorkout } from "./liveWorkout";
import { mockBody } from "./mockBody";
import type { RestAlarm } from "./restAlarm";
import { mockStore } from "./store/mockStore";
import type { LocalStore } from "./store/storeTypes";
import type { WorkoutServices } from "./workoutTypes";

const noAlarm: RestAlarm = {
  set: async () => {},
  exact: async () => true,
  openExactSettings: async () => {},
};

/** The live one without a file. A test that needs workouts gives them to the store and the body. */
export function mockWorkout(
  store: LocalStore = mockStore(),
  body: BodyServices = mockBody(),
  alarm: RestAlarm = noAlarm,
): WorkoutServices {
  return liveWorkout(store, body, alarm);
}
