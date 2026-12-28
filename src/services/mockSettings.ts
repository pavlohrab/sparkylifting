import type { SwimLevel } from "../core/poolParts";
import type { SettingsServices } from "./settingsTypes";

export function mockSettings(start: { started?: boolean } = {}): SettingsServices {
  let started = start.started ?? false;
  let level: SwimLevel | null = null;
  return {
    started: async () => started,
    setStarted: async () => {
      started = true;
    },
    swimLevel: async () => level,
    setSwimLevel: async (next) => {
      level = next;
    },
  };
}
