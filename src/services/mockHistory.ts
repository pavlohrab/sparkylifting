import { dayBefore } from "../core/body";
import type { WorkoutRecord } from "../core/workoutTypes";
import type { HistoryServices, RecentSets } from "./historyTypes";

export function mockHistory(
  start: RecentSets[] = [],
  workouts: WorkoutRecord[] = [],
): HistoryServices {
  const all = structuredClone(start);
  return {
    workout: async (id) => structuredClone(workouts.find((one) => one.id === id) ?? null),
    lastSets: async () => [],
    bestOfFive: async () => ({}),
    recentSets: async (days, today) => {
      const from = dayBefore(today, days - 1);
      return structuredClone(all.filter(({ date }) => date >= from && date <= today));
    },
  };
}
