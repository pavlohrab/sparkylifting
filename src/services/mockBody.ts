import type { Body, Injury, Mark } from "../core/body";
import type { WorkoutRecord } from "../core/workoutTypes";
import type { BodyServices } from "./bodyTypes";
import type { ExerciseServices } from "./exercisesTypes";
import { liveBody } from "./liveBody";
import type { BodyStore } from "./liveBody";
import { mockExercises } from "./mockExercises";
import type { Kind, Row } from "./store/storeTypes";

type Start = { kind: Kind; value: { id: string } };

/** The rows of a store, without a file. */
function rowsInMemory(start: Start[]): BodyStore {
  const rows = new Map<string, Row>();
  const row = (kind: Kind, id: string) => rows.get(`${kind} ${id}`) ?? null;
  const put = (kind: Kind, id: string, value: unknown) => {
    const change = (row(kind, id)?.change ?? 0) + 1;
    rows.set(`${kind} ${id}`, { kind, id, value, shape: 1, change, deleted: value === null });
  };
  for (const { kind, value } of structuredClone(start)) put(kind, value.id, value);
  /** In the order of the ids, as in the file. */
  const list = async <T>(kind: Kind) =>
    structuredClone([...rows.values()].filter((one) => one.kind === kind && !one.deleted))
      .sort((a, b) => (a.id < b.id ? -1 : 1))
      .map(({ value }) => value as T);
  return {
    list,
    workoutsSince: async (day) =>
      (await list<WorkoutRecord>("workout")).filter(({ date }) => date >= day),
    // Nothing writes a workout here
    workoutWrites: () => 0,
    get: async <T>(kind: Kind, id: string) =>
      structuredClone(row(kind, id)?.value ?? null) as T | null,
    unreadable: async () => [],
    row: async (kind, id) => structuredClone(row(kind, id)),
    write: async (changes) => {
      const fits = changes.every(
        ({ kind, id, ifChange }) =>
          ifChange === undefined || ifChange === (row(kind, id)?.change ?? 0),
      );
      if (fits) for (const { kind, id, value } of structuredClone(changes)) put(kind, id, value);
      return fits;
    },
  };
}

/**
 * The live one without a file. Marks, injuries and workouts are rows. Anything else in `start`,
 * such as `tired`, takes the place of what the workouts say.
 */
export function mockBody(
  start: Partial<Body> = {},
  from: { workouts?: WorkoutRecord[]; exercises?: Pick<ExerciseServices, "muscles"> } = {},
): BodyServices {
  const { marks = [], injuries = [], over = [], ...others } = structuredClone(start);
  const rows: Start[] = [
    ...[...marks, ...injuries, ...over].map((value: Mark | Injury): Start => ({
      kind: "area" in value ? "injury" : "mark",
      value,
    })),
    ...(from.workouts ?? []).map((value): Start => ({ kind: "workout", value })),
  ];
  let number = 0;
  const newId = (kind: Kind): string => {
    number += 1;
    const id = `${kind}-${number}`;
    return rows.some(({ value }) => value.id === id) ? newId(kind) : id;
  };
  const live = liveBody(rowsInMemory(rows), from.exercises ?? mockExercises(), newId);
  const mock: BodyServices = {
    ...live,
    // Its rows are its own, so a finish on another store doesn't change them
    on: () => mock,
    read: async (today) => structuredClone({ ...(await live.read(today)), ...others }),
  };
  return mock;
}
