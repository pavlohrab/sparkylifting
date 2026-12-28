/**
 * What a finish would give, before it is saved. It is `finish` itself, run on a copy of the store
 * that takes the writes into memory, so the two can't say something else.
 */
import type { TargetView } from "../core/targetTypes";
import type { FinishAnswers } from "../core/workoutTypes";
import { addLog } from "../log";
import type { BodyServices } from "./bodyTypes";
import type { Change, Kind, LocalStore, Row } from "./store/storeTypes";
import type { WorkoutServices } from "./workoutTypes";

/**
 * `first` is what the service has in memory and the store may not have yet. `open` makes the
 * service that finishes, on the copy.
 */
export async function previewOf(
  open: (store: LocalStore, body: BodyServices) => WorkoutServices,
  store: LocalStore,
  body: BodyServices,
  first: Change[],
  answers: FinishAnswers,
  today: string,
): Promise<Record<string, TargetView>> {
  try {
    // As it is now, before the first wait
    const writes = structuredClone(first);
    const copy = copyOf(store);
    await copy.write(writes);
    return (await open(copy, body.on(copy)).finish(answers, today)).targets;
  } catch (error) {
    addLog(`[Lifting] Could not work out what comes next time: ${error}`, "ERROR");
    return {};
  }
}

const nameOf = (kind: Kind, id: string) => `${kind} ${id}`;
const idOf = (value: unknown) => (value as { id?: string } | null)?.id ?? "";

/** Reads what `store` has with the writes on top. `store` never gets a write. */
function copyOf(store: LocalStore): LocalStore {
  const over = new Map<string, Row>();
  let workoutWrites = 0;

  const row = async (kind: Kind, id: string) =>
    over.get(nameOf(kind, id)) ?? (await store.row(kind, id));

  /** The rows of a kind that can be listed have their id in the value. */
  function merged<T>(kind: Kind, values: T[]): T[] {
    const own = [...over.values()].filter((one) => one.kind === kind);
    if (own.length === 0) return values;
    const written = new Set(own.map(({ id }) => id));
    const rest = values.filter((value) => !written.has(idOf(value)));
    const added = own.filter((one) => !one.deleted).map(({ value }) => value as T);
    return structuredClone([...rest, ...added]).sort((a, b) => (idOf(a) < idOf(b) ? -1 : 1));
  }

  return {
    ...store,
    row,
    get: async <T>(kind: Kind, id: string) => {
      const one = over.get(nameOf(kind, id));
      return one ? (structuredClone(one.value) as T | null) : store.get<T>(kind, id);
    },
    list: async <T>(kind: Kind) => merged(kind, await store.list<T>(kind)),
    workoutsSince: async (day) =>
      merged("workout", await store.workoutsSince(day)).filter((value) => {
        const date = (value as { date?: unknown }).date;
        return typeof date !== "string" || date >= day;
      }),
    workoutWrites: () => store.workoutWrites() + workoutWrites,
    write: async (changes) => {
      const rows = await Promise.all(changes.map(({ kind, id }) => row(kind, id)));
      const fits = changes.every(
        ({ ifChange }, i) => ifChange === undefined || ifChange === (rows[i]?.change ?? 0),
      );
      if (!fits) return false;
      changes.forEach(({ kind, id, value }, i) => {
        // As the file gives it back
        const stored = value === null ? null : (JSON.parse(JSON.stringify(value)) as unknown);
        const change = (rows[i]?.change ?? 0) + 1;
        const deleted = value === null;
        over.set(nameOf(kind, id), { kind, id, value: stored, shape: 1, change, deleted });
      });
      if (changes.some(({ kind }) => kind === "workout")) workoutWrites += 1;
      return true;
    },
  };
}
