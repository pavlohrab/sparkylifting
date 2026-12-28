import type { SettingsServices } from "./settingsTypes";

export function mockSettings(start: { started?: boolean } = {}): SettingsServices {
  let started = start.started ?? false;
  return {
    started: async () => started,
    setStarted: async () => {
      started = true;
    },
  };
}
