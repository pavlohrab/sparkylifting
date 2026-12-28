import { liveSwims, runningSwim, swimmerFrom } from "./liveSwims";
import { mockBody } from "./mockBody";
import { mockStore } from "./store/mockStore";
import { mockWorkout } from "./mockWorkout";
import type { SwimServices, SwimSettings } from "./swimsTypes";

/** The settings are in memory, and the routines are those of `store`. */
export function mockSwims(
  start: Partial<SwimSettings> = {},
  store = mockStore(),
  body = mockBody(),
  workout = mockWorkout(store, body),
): SwimServices {
  const live = liveSwims(store, body, workout);
  let value: SwimSettings = {
    on: false,
    level: null,
    pace: null,
    poolMeters: 25,
    noBallOn: null,
    atTeamOn: null,
    ...start,
  };
  const settings = async () => ({ ...value });
  return {
    ...live,
    ...swimmerFrom(settings, body, store),
    ...runningSwim(settings, body, workout, store),
    settings,
    set: async (next) => {
      value = { ...value, ...next };
    },
  };
}
