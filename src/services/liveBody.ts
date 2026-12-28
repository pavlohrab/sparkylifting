import { MUSCLE_NAME } from "../catalog/labels";
import type { Muscle } from "../catalog/types";
import { daysBetween, NO_BODY } from "../core/body";
import type { Mark, Moment } from "../core/body";
import { SORE_DAYS } from "../core/bodyState";
import { addLog } from "../log";
import { newUuid } from "../newUuid";
import type { BodyServices } from "./bodyTypes";
import type { Change, LocalStore } from "./store/storeTypes";

type Marks = { opened: Mark[]; closed: Mark[] };
type MarkStore = Pick<LocalStore, "list" | "row" | "write">;

const isMoment = (value: Moment | null | undefined) =>
  !Number.isNaN(Date.parse(value?.day ?? "")) && !Number.isNaN(Date.parse(value?.at ?? ""));

function isMark(value: unknown): value is Mark {
  const mark = value as Mark | null;
  return (
    typeof mark?.id === "string" &&
    Object.hasOwn(MUSCLE_NAME, mark.muscle) &&
    (mark.kind === "sore" || mark.kind === "hurt") &&
    isMoment(mark.from) &&
    (mark.to === null || isMoment(mark.to))
  );
}

const lasts = ({ kind, from, to }: Mark, today: string) =>
  to === null && (kind === "hurt" || daysBetween(from.day, today) < SORE_DAYS);

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const closing = (marks: Mark[], now: Moment) => marks.map((mark) => ({ ...mark, to: { ...now } }));

/** `closed` have their `to`. A soreness that no longer lasts is closed too, and starts again. */
export function withMark(
  marks: Mark[],
  muscles: Muscle[],
  kind: Mark["kind"],
  now: Moment,
  newId = newUuid,
): Marks {
  const opened: Mark[] = [];
  const closed: Mark[] = [];
  for (const muscle of new Set(muscles)) {
    const open = marks.filter((mark) => mark.muscle === muscle && mark.to === null);
    const same = open.filter((mark) => mark.kind === kind && lasts(mark, now.day));
    closed.push(
      ...closing(
        open.filter((mark) => !same.includes(mark)),
        now,
      ),
    );
    if (same.length === 0) {
      opened.push({ id: newId(), muscle, kind, from: { ...now }, to: null });
    }
  }
  return { opened, closed };
}

/** The closed ones have no `ifChange`, because a mark doesn't know the `change` of its row. */
export function markChanges({ opened, closed }: Marks): Change[] {
  return [
    ...opened.map((mark): Change => ({ kind: "mark", id: mark.id, value: mark, ifChange: 0 })),
    ...closed.map((mark): Change => ({ kind: "mark", id: mark.id, value: mark })),
  ];
}

/** The last write of each store. Two services on one share their turns. */
const lastWrites = new WeakMap<MarkStore, Promise<unknown>>();

export function liveBody(store: MarkStore, newId = newUuid): BodyServices {
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const run = (lastWrites.get(store) ?? Promise.resolve()).then(work);
    lastWrites.set(
      store,
      run.catch(() => {}),
    );
    return run;
  }

  async function allMarks(): Promise<Mark[]> {
    return (await store.list<unknown>("mark")).filter((value): value is Mark => {
      if (isMark(value)) return true;
      addLog(`[Lifting] Could not read mark ${(value as Mark | null)?.id}`, "ERROR");
      return false;
    });
  }

  /** Each with the `change` of its row. */
  async function openMarks(): Promise<{ mark: Mark; change: number }[]> {
    const open = (await allMarks()).filter(({ to }) => to === null);
    const rows = await Promise.all(open.map(({ id }) => store.row("mark", id)));
    return rows.flatMap((row) =>
      row && isMark(row.value) && row.value.to === null
        ? [{ mark: row.value, change: row.change }]
        : [],
    );
  }

  /** False when a row changed since we read it. A write that throws may still be saved. */
  async function written(changes: Change[]): Promise<boolean> {
    const first = changes[0];
    if (!first) return true;
    try {
      return await store.write(changes);
    } catch (error) {
      // All are saved or none, so one tells.
      const row = await store.row("mark", first.id);
      if (row?.change === (first.ifChange ?? 0) + 1 && isSame(row.value, first.value)) return true;
      throw error;
    }
  }

  /** Leaves out a muscle that was changed later. */
  async function takeBack({ opened, closed }: Marks): Promise<void> {
    const all = [...opened, ...closed];
    for (;;) {
      const open = await openMarks();
      const changes: Change[] = [];
      for (const muscle of new Set(all.map((mark) => mark.muscle))) {
        const own = all.filter((mark) => mark.muscle === muscle);
        const rows = await Promise.all(own.map(({ id }) => store.row("mark", id)));
        const fits = rows.every((row, i) => row && isSame(row.value, own[i]));
        const others = open.some(
          ({ mark }) => mark.muscle === muscle && !own.some(({ id }) => id === mark.id),
        );
        if (!fits || others) continue;
        own.forEach((mark, i) => {
          const value = opened.includes(mark) ? null : { ...mark, to: null };
          changes.push({ kind: "mark", id: mark.id, value, ifChange: rows[i]?.change });
        });
      }
      if (await written(changes)) return;
    }
  }

  const change = (make: (marks: Mark[]) => Marks) =>
    inTurn(async () => {
      for (;;) {
        const open = await openMarks();
        const changed = make(open.map(({ mark }) => mark));
        const changes = markChanges(changed).map((one) => ({
          ...one,
          ifChange: open.find(({ mark }) => mark.id === one.id)?.change ?? 0,
        }));
        if (await written(changes)) return { undo: () => inTurn(() => takeBack(changed)) };
      }
    });

  return {
    read: async (today) => {
      const marks = (await allMarks()).sort(
        (a, b) => Date.parse(a.from.at) - Date.parse(b.from.at),
      );
      return {
        ...structuredClone(NO_BODY),
        marks: marks.filter((mark) => lasts(mark, today)),
        over: marks.filter(({ to }) => to !== null),
      };
    },
    mark: (muscles, kind, now) => {
      // As they are now, because the caller may go on changing them
      const [of, at] = structuredClone([muscles, now] as const);
      return change((marks) => withMark(marks, of, kind, at, newId));
    },
    unmark: (muscles, now) => {
      const [of, at] = structuredClone([muscles, now] as const);
      return change((marks) => ({
        opened: [],
        closed: closing(
          marks.filter(({ muscle }) => of.includes(muscle)),
          at,
        ),
      }));
    },
  };
}
