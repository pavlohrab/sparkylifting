import { dayBefore } from "../core/body";
import { changedWorkout, entriesOf, strengthOf } from "../core/pastWorkouts";
import { newBests, pastOf } from "../core/lookingBack";
import type { WorkoutRecord } from "../core/workoutTypes";
import type { HistoryServices, RecentSets } from "./historyTypes";

export function mockHistory(
  start: RecentSets[] = [],
  workouts: WorkoutRecord[] = [],
): HistoryServices {
  const all = structuredClone(start);
  let kept = structuredClone(workouts);
  return {
    past: async (pages, today) => pastOf(kept, pages, today),
    onDay: async (date) => entriesOf(kept.filter((one) => one.date === date)),
    strength: async (today) => ({
      lines: strengthOf(kept, today),
      bests: newBests(kept, today),
    }),
    change: async (id, sets) => {
      const before = kept;
      kept = kept.map((one) => (one.id === id ? changedWorkout(one, sets) : one));
      return {
        undo: async () => {
          kept = before;
        },
      };
    },
    workout: async (id) => structuredClone(kept.find((one) => one.id === id) ?? null),
    lastSets: async () => [],
    bestOfFive: async () => ({}),
    recentSets: async (days, today) => {
      const from = dayBefore(today, days - 1);
      return structuredClone(all.filter(({ date }) => date >= from && date <= today));
    },
  };
}
