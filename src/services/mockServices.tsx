import { mockBody } from "./mockBody";
import { mockConnection } from "./mockConnection";
import { mockExercises } from "./mockExercises";
import { mockRoutines } from "./mockRoutines";
import { mockSettings } from "./mockSettings";
import type { LiftingServices } from "./types";

/** A mock for every domain. A test gives the ones that it looks at. */
export function mockServices(overrides: Partial<LiftingServices> = {}): LiftingServices {
  return {
    body: mockBody(),
    connection: mockConnection(),
    exercises: mockExercises(),
    routines: mockRoutines(),
    settings: mockSettings(),
    ...overrides,
  };
}
