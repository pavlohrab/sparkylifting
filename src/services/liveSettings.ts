import type { SettingsServices } from "./settingsTypes";

/** Kept in memory, so a restart forgets it. */
export function liveSettings(): SettingsServices {
  let started = false;
  return {
    started: async () => started,
    setStarted: async () => {
      started = true;
    },
  };
}
