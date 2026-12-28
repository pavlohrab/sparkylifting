import { mockRoutines } from "./mockRoutines";
import { mockSettings } from "./mockSettings";
import type { LiftingServices } from "./types";

/** A mock for every domain. A test gives the ones that it looks at. */
export function mockServices(overrides: Partial<LiftingServices> = {}): LiftingServices {
  return { routines: mockRoutines(), settings: mockSettings(), ...overrides };
}
