import { liveAppCardio } from "./cardioApp";
import { cardioRoutines, liveRoutines } from "./liveRoutines";
import { mockBackup } from "./mockBackup";
import { mockHevy } from "./mockHevy";
import { mockBody } from "./mockBody";
import { mockConnection } from "./mockConnection";
import { mockExercises } from "./mockExercises";
import { mockHealth } from "./mockHealth";
import { mockHistory } from "./mockHistory";
import { mockPlan } from "./mockPlan";
import { mockPrograms } from "./mockPrograms";
import { mockReminders } from "./mockReminders";
import { mockReview } from "./mockReview";
import { mockSettings } from "./mockSettings";
import { mockSwims } from "./mockSwims";
import { mockSync } from "./mockSync";
import { mockWorkout } from "./mockWorkout";
import { mockStore } from "./store/mockStore";
import type { LiftingServices } from "./types";

/**
 * A mock for every domain. A test gives the ones that it looks at. The plan and the routines have
 * one store, so a test that looks at both gives both on one.
 */
export function mockServices(overrides: Partial<LiftingServices> = {}): LiftingServices {
  const store = mockStore();
  const body = overrides.body ?? mockBody();
  const workout = overrides.workout ?? mockWorkout(store, body);
  return {
    backup: mockBackup(),
    hevy: mockHevy(),
    body,
    cardio: liveAppCardio(store, { body, workout }),
    cardioRoutines: cardioRoutines(store),
    connection: mockConnection(),
    exercises: mockExercises(),
    health: mockHealth(),
    history: mockHistory(),
    plan: mockPlan({}, store),
    programs: mockPrograms(),
    reminders: mockReminders(overrides.history, overrides.body),
    review: mockReview(),
    routines: liveRoutines(store),
    settings: mockSettings(),
    swims: mockSwims({}, store, body, workout),
    sync: mockSync(),
    workout,
    ...overrides,
  };
}
