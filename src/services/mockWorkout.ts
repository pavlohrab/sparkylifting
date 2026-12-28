import type { BodyServices } from "./bodyTypes";
import { liveWorkout } from "./liveWorkout";
import { mockBody } from "./mockBody";
import { mockStore } from "./store/mockStore";
import type { LocalStore } from "./store/storeTypes";
import type { WorkoutServices } from "./workoutTypes";

/** The live one without a file. A test that needs workouts gives them to the store and the body. */
export function mockWorkout(
  store: LocalStore = mockStore(),
  body: BodyServices = mockBody(),
): WorkoutServices {
  return liveWorkout(store, body);
}
