import { dayBefore } from "../core/body";
import { changedWorkout, entriesOf } from "../core/pastWorkouts";
import { newBests, pastOf } from "../core/lookingBack";
import { muscleRows } from "../core/muscleStrength";
import { changedSwim, swimParts } from "../core/pastSwims";
import type { WorkoutRecord } from "../core/workoutTypes";
import type { HistoryServices, RecentSets } from "./historyTypes";

export function mockHistory(
  start: RecentSets[] = [],
  workouts: WorkoutRecord[] = [],
): HistoryServices {
  const all = structuredClone(start);
  let kept = structuredClone(workouts);
  const correct = (id: string, make: (one: WorkoutRecord) => WorkoutRecord) => {
    const before = kept;
    kept = kept.map((one) => (one.id === id ? make(one) : one));
    return {
      undo: async () => {
        kept = before;
      },
    };
  };
  const recentSets = async (days: number, today: string) => {
    const from = dayBefore(today, days - 1);
    return structuredClone(all.filter(({ date }) => date >= from && date <= today));
  };
  return {
    past: async (pages, today) => pastOf(kept, pages, today),
    changeSwim: async (id, parts) => correct(id, (one) => changedSwim(one, parts)),
    onDay: async (date) => entriesOf(kept.filter((one) => one.date === date)),
    strength: async (today) => ({
      ...muscleRows(kept, today),
      lifted: kept.some(({ sport, exercises }) => sport === "lift" && exercises.length > 0),
      bests: newBests(kept, today),
    }),
    change: async (id, sets) => correct(id, (one) => changedWorkout(one, sets)),
    workout: async (id) => structuredClone(kept.find((one) => one.id === id) ?? null),
    lastSets: async () => [],
    bestOfFive: async () => ({}),
    recentSets,
    week: async (days, today) => {
      const from = dayBefore(today, days - 1);
      const swims = kept.filter(({ date, sport }) => date <= today && sport !== "lift");
      return {
        sets: await recentSets(days, today),
        swims: swims
          .filter(({ date }) => date >= from)
          .flatMap(({ exercises }) => swimParts(exercises)),
        swam: swims.length > 0,
        lifted: all.length > 0 || kept.some(({ sport }) => sport === "lift"),
        first: !all.length && !kept.length,
      };
    },
  };
}
