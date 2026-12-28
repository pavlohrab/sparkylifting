import { dayBefore } from "../core/body";
import { changedWorkout, entriesOf, firstDayShown, strengthOf } from "../core/pastWorkouts";
import type { WorkoutRecord } from "../core/workoutTypes";
import type { HistoryServices, RecentSets } from "./historyTypes";

export function mockHistory(
  start: RecentSets[] = [],
  workouts: WorkoutRecord[] = [],
): HistoryServices {
  const all = structuredClone(start);
  let kept = structuredClone(workouts);
  return {
    workouts: async (page) => entriesOf(kept).slice(page * 20, (page + 1) * 20),
    onDay: async (date) => entriesOf(kept.filter((one) => one.date === date)),
    days: async (today) => {
      const from = firstDayShown(today);
      return [...new Set(kept.map(({ date }) => date))]
        .filter((date) => date >= from && date <= today)
        .sort();
    },
    strength: async (today) => strengthOf(kept, today),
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
