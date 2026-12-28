import { liveSwims, swimmerFrom } from "./liveSwims";
import { mockBody } from "./mockBody";
import { mockStore } from "./store/mockStore";
import type { SwimServices, SwimSettings } from "./swimsTypes";

/** The settings are in memory, and the routines are those of `store`. */
export function mockSwims(
  start: Partial<SwimSettings> = {},
  store = mockStore(),
  body = mockBody(),
): SwimServices {
  const live = liveSwims(store, body);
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
    ...swimmerFrom(settings, body),
    settings,
    set: async (next) => {
      value = { ...value, ...next };
    },
  };
}
