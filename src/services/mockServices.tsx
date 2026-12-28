import { mockExercises } from "./mockExercises";
import { mockSettings } from "./mockSettings";
import type { LiftingServices } from "./types";

/** A mock for every domain. A test gives the ones that it looks at. */
export function mockServices(overrides: Partial<LiftingServices> = {}): LiftingServices {
  return { settings: mockSettings(), exercises: mockExercises(), ...overrides };
}
