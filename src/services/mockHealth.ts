import type { HealthServices } from "./healthTypes";

export function mockHealth(overrides: Partial<HealthServices> = {}): HealthServices {
  let isOn = false;
  return {
    isOn: async () => isOn,
    access: async () => "allowed",
    turnOn: async () => {
      isOn = true;
      return "on";
    },
    turnOff: async () => {
      isOn = false;
    },
    openSettings: () => {},
    writeDay: async () => {},
    otherAppWrites: async () => false,
    ...overrides,
  };
}
