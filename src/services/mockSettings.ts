import type { SettingsServices, Training } from "./settingsTypes";

export function mockSettings(
  start: { started?: boolean; training?: Partial<Training> } = {},
): SettingsServices {
  let started = start.started ?? false;
  let training: Training = { suggest: true, effort: "words", dark: null, ...start.training };
  return {
    started: async () => started,
    weightKg: async () => null,
    setStarted: async () => {
      started = true;
    },
    training: async () => training,
    setTraining: async (change) => {
      training = { ...training, ...change };
    },
  };
}
