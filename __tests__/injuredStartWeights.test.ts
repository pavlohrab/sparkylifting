import { liveExercises } from "../src/services/liveExercises";
import { liveHistory } from "../src/services/liveHistory";
import { mockStore } from "../src/services/store/mockStore";

const at = (day: string) => `${day}T10:00:00.000Z`;

const workout = (id: string, day: string, kg: number, from?: "hevy") => ({
  id,
  date: day,
  startedAt: at(day),
  finishedAt: at(day),
  name: "Push",
  sport: "lift",
  routineId: null,
  feel: null,
  pain: false,
  exercises: [
    {
      entryId: `${id}-1`,
      key: "barbell-bench-press",
      name: "Barbell Bench Press",
      supersetGroup: null,
      pain: null,
      state: null,
      program: false,
      planned: 1,
      asked: null,
      full: null,
      sets: [{ kg, reps: 5, seconds: null, meters: null, warmup: false }],
    },
  ],
  ...(from && { from }),
});

test("Start weights take nothing from an imported lift during an injury, also after it healed", async () => {
  const rows = [workout("a", "2026-12-01", 60, "hevy"), workout("b", "2026-12-12", 90, "hevy")];
  const injury = {
    id: "i",
    area: "shoulder",
    side: "left",
    cleared: null,
    from: { day: "2026-12-10", at: at("2026-12-10") },
    to: { day: "2026-12-20", at: at("2026-12-20") },
  };
  const store = mockStore([
    ...rows.map((value) => ({ kind: "workout" as const, id: value.id, value })),
    { kind: "injury", id: "i", value: injury },
  ]);
  const history = liveHistory(store, liveExercises(store));
  expect(await history.bestOfFive("2026-12-29")).toEqual({ "barbell-bench-press": 60 });
});
