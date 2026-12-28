import { liveSwims } from "./liveSwims";
import { mockStore } from "./store/mockStore";
import type { SwimServices, SwimSettings } from "./swimsTypes";

/** The settings are in memory, and the routines are those of `store`. */
export function mockSwims(start: Partial<SwimSettings> = {}, store = mockStore()): SwimServices {
  const live = liveSwims(store);
  let value: SwimSettings = {
    on: false,
    level: null,
    pace: null,
    poolMeters: 25,
    noBallOn: null,
    atTeamOn: null,
    ...start,
  };
  return {
    ...live,
    settings: async () => ({ ...value }),
    set: async (next) => {
      value = { ...value, ...next };
    },
  };
}
