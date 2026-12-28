import type { SwimLevel } from "../core/poolParts";
import type { SettingsServices } from "./settingsTypes";
import type { LocalStore } from "./store/storeTypes";

export function liveSettings(store: LocalStore): SettingsServices {
  return {
    started: async () => (await store.get("setting", "started")) === true,
    setStarted: async () => {
      await store.write([{ kind: "setting", id: "started", value: true }]);
    },
    swimLevel: () => store.get<SwimLevel>("setting", "swim-level"),
    setSwimLevel: async (level) => {
      await store.write([{ kind: "setting", id: "swim-level", value: level }]);
    },
  };
}
