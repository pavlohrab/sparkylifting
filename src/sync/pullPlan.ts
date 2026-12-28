/**
 * Brings in the plan of the server when the phone never had one, and lets the linked routines follow
 * what was changed on the web. The phone wins: a row that was edited or deleted here stays as it is.
 */
import { byId } from "../catalog/types";
import { matchServer, type ServerExercise } from "../core/match";
import type { ProgramStart } from "../core/programs";
import {
  type OwnExercise,
  type Routine,
  type RoutineExercise,
  routineExercise,
} from "../core/routineTypes";
import type { Plan } from "../core/week";
import { addLog } from "../log";
import { newUuid } from "../newUuid";
import type { Change, Link, LinkChange, LocalStore, Row } from "../services/store/storeTypes";
import { bringExercises, exerciseIds } from "./exercises";
import { fromPreset, routineIdIn } from "./routineBody";
import type { WorkoutPlanTemplate, WorkoutPreset } from "./serverTypes";
import type { SyncServer } from "./syncTypes";

/** The name that `toPlanBody` gives our plan. It makes no folder. */
const OUR_NAME = "SparkyLifting";
const DAYS_A_WEEK = /SparkyLifting, ([1-7]) days? a week/;

type Assignment = NonNullable<WorkoutPlanTemplate["assignments"]>[number];
type LiftRoutine = Extract<Routine, { sport: "lift" }>;

/** The phone as it was before the first request, so that a later edit on it makes a write fail. */
async function snapshot(store: LocalStore, account: string) {
  const rows = await store.rows();
  const unreadable = await store.unreadable(["plan", "routine", "program"]);
  const links = (await store.links()).filter((l) => l.account === account && l.kind === "routine");
  const byKey = new Map(rows.map((row) => [`${row.kind} ${row.id}`, row]));
  const unread = new Set(unreadable.filter((u) => !u.link).map((u) => `${u.kind} ${u.id}`));
  /** What the server calls each routine that has a link, also one that we can't read. */
  const serverIds = new Map(links.map(({ id, link }) => [id, link?.serverId ?? null]));
  for (const { id, kind, link } of unreadable) {
    if (kind === "routine" && link?.account === account) serverIds.set(id, link.serverId);
  }
  /** The id of our routine for each preset that has a link. */
  const linked = new Map([...serverIds].flatMap(([id, on]) => (on === null ? [] : [[on, id]])));
  return {
    row: (kind: Row["kind"], id: string): Row | undefined => byKey.get(`${kind} ${id}`),
    /** Also one that this version can't read. */
    has: (kind: Row["kind"], id: string) =>
      byKey.has(`${kind} ${id}`) || unread.has(`${kind} ${id}`),
    links,
    serverIds,
    linked,
  };
}

type Phone = Awaited<ReturnType<typeof snapshot>>;

/**
 * The exercise of a routine for each exercise of these presets. One that the routine has already
 * stays as it is there, such as its step. Null for a preset with one that the server doesn't list.
 */
async function exercisesFor(
  store: LocalStore,
  server: SyncServer,
  account: string,
  presets: WorkoutPreset[],
) {
  let ids = await exerciseIds(store, account);
  const unknown = new Set(
    presets
      .flatMap((p) => p.exercises.map((e) => e.exercise_id))
      .filter((id) => ids.keyOf(id) === null),
  );
  const theirs = new Map<string, ServerExercise>();
  if (unknown.size) {
    for (const one of await server.exercises()) {
      if (unknown.has(one.id)) theirs.set(one.id, one);
    }
    await bringExercises(store, account, [...theirs.values()]);
    ids = await exerciseIds(store, account);
  }
  const own = new Map((await store.list<OwnExercise>("own-exercise")).map((e) => [e.id, e]));
  // Of two equal exercises only one may be linked, so the other one is found by what it is
  const keyOf = (serverId: string) => {
    const known = theirs.get(serverId);
    return ids.keyOf(serverId) ?? (known && matchServer(known)?.id) ?? null;
  };

  return (preset: WorkoutPreset, routine?: LiftRoutine) => {
    const left = [...(routine?.exercises ?? [])];
    const found = new Map<string, RoutineExercise[]>();
    for (const { exercise_id } of preset.exercises) {
      const key = keyOf(exercise_id);
      const at = left.findIndex((e) => (e.catalogId ?? e.ownId) === key);
      const exercise = key === null ? undefined : (byId(key) ?? own.get(key));
      const usual =
        key !== null && at >= 0 ? left.splice(at, 1)[0] : exercise && routineExercise(exercise);
      if (!usual) {
        addLog(`[Lifting] The preset ${preset.id} has an exercise that we don't know`, "WARNING");
        return null;
      }
      found.set(exercise_id, [...(found.get(exercise_id) ?? []), usual]);
    }
    // `fromPreset` asks in the order of the preset
    return (serverId: string): RoutineExercise => found.get(serverId)!.shift()!;
  };
}

const startChanges = (phone: Phone, routineId: string, starts: Record<string, ProgramStart>) =>
  Object.entries(starts).flatMap(([key, value]): Change[] => {
    const id = `${routineId}:${key}`;
    return phone.has("program", id) ? [] : [{ kind: "program", id, value, ifChange: 0 }];
  });

const linkTo = (serverId: number, sentChange: number, original: unknown): Link => ({
  serverId: String(serverId),
  state: "linked",
  sentChange,
  revision: null,
  original,
});

/** In the order of the sessions, and for days of a week from Monday. */
const inOrder = (assignments: Assignment[]) =>
  [...assignments].sort(
    (a, b) =>
      (a.session_index ?? 0) - (b.session_index ?? 0) ||
      (((a.day_of_week ?? 0) + 6) % 7) - (((b.day_of_week ?? 0) + 6) % 7) ||
      (a.sort_order ?? 0) - (b.sort_order ?? 0),
  );

/** The routine of each preset of the plan that we don't have a link for. */
function routineIdsFor(presets: WorkoutPreset[], all: WorkoutPreset[], phone: Phone) {
  const byAge = [...all].sort((a, b) => a.id - b.id);
  return new Map(
    presets.map((preset) => {
      const linked = phone.linked.get(String(preset.id));
      if (linked !== undefined) return [preset.id, linked];
      const mark = routineIdIn(preset.description);
      // A copy that somebody made on the web has the mark too, and it is newer
      const isOurs =
        mark !== null &&
        byAge.find((p) => routineIdIn(p.description) === mark)!.id === preset.id &&
        (phone.serverIds.get(mark) ?? null) === null;
      return [preset.id, isOurs ? mark : newUuid()];
    }),
  );
}

async function pullActivePlan(
  store: LocalStore,
  server: SyncServer,
  account: string,
  today: string,
  phone: Phone,
  presets: () => Promise<WorkoutPreset[]>,
): Promise<void> {
  if (phone.has("plan", "current")) return;
  const plans = await server.activePlans(today);
  if (!plans.length) return;
  const all = await presets();
  const byPreset = new Map(all.map((p) => [p.id, p]));
  const assigned = (p: WorkoutPlanTemplate) =>
    inOrder(p.assignments ?? []).filter((a) => byPreset.has(a.workout_preset_id!));
  const template = plans.find((p) => assigned(p).length > 0);
  if (!template) return;

  const chosen = assigned(template);
  const used = [...new Set(chosen.map((a) => byPreset.get(a.workout_preset_id!)!))];
  const routineIds = routineIdsFor(used, all, phone);
  const isNew = (preset: WorkoutPreset) => !phone.has("routine", routineIds.get(preset.id)!);
  const exerciseOf = await exercisesFor(store, server, account, used.filter(isNew));

  const name = template.plan_name === OUR_NAME ? null : template.plan_name;
  const changes: Change[] = [];
  const links: LinkChange[] = [];
  const taken = new Map<number, string>();
  const link = (id: string, value: Link) =>
    links.push({ account, kind: "routine", id, link: value });
  for (const preset of used) {
    const id = routineIds.get(preset.id)!;
    if (isNew(preset)) {
      const exercises = exerciseOf(preset);
      if (!exercises) continue;
      const { routine, starts } = fromPreset(preset, exercises, id);
      const value = { ...routine, folder: name };
      changes.push({ kind: "routine", id, value, ifChange: 0 });
      changes.push(...startChanges(phone, id, starts));
      link(id, linkTo(preset.id, 1, preset));
    } else {
      // A deleted one doesn't come back
      if (phone.row("routine", id)?.deleted) continue;
      // Without a link it would be sent as a second preset. 0 keeps it waiting
      if (!phone.serverIds.has(id)) link(id, linkTo(preset.id, 0, preset));
    }
    taken.set(preset.id, id);
  }

  const sessions = chosen.flatMap((a) => {
    const id = taken.get(a.workout_preset_id!);
    return id === undefined ? [] : [{ id, day: a.day_of_week }];
  });
  if (!sessions.length) return;
  const order = sessions.map(({ id }) => id);
  const isWeekly = template.schedule_type === "weekly";
  // A routine has one day in a fixed plan, so one that comes twice in a week goes in order
  const isRepeated = isWeekly && new Set(order).size < order.length;
  const isFixed = isWeekly && !isRepeated;
  const said = isRepeated ? undefined : DAYS_A_WEEK.exec(template.description ?? "")?.[1];
  const days = isFixed ? sessions.flatMap(({ id, day }) => (day === null ? [] : [[id, day]])) : [];
  const value: Plan = {
    start: template.start_date.slice(0, 10),
    order,
    daysPerWeek: said ? Number(said) : Math.min(order.length, 7),
    mode: isFixed ? "fixed" : "in-order",
    weekday: Object.fromEntries(days),
  };
  changes.push({ kind: "plan", id: "current", value, ifChange: 0 });
  links.push({ account, kind: "plan", id: "current", link: linkTo(template.id, 1, template) });
  await store.write(changes, links);
}

/** The same whatever order the keys are in. */
const textOf = (value: unknown): string =>
  JSON.stringify(value, (_, v: unknown) =>
    v !== null && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );

async function followPresets(
  store: LocalStore,
  server: SyncServer,
  account: string,
  phone: Phone,
  presets: () => Promise<WorkoutPreset[]>,
): Promise<void> {
  const linked = phone.links.flatMap(({ id, link }) =>
    link?.state === "linked" && link.serverId !== null ? [{ id, link }] : [],
  );
  if (!linked.length) return;
  const there = new Map((await presets()).map((p) => [String(p.id), p]));
  const changed: { id: string; link: Link; preset: WorkoutPreset; row: Row }[] = [];
  for (const { id, link } of linked) {
    const row = phone.row("routine", id);
    // A deleted one is for `removeRoutines`
    if (!row || row.deleted) continue;
    const preset = there.get(link.serverId!);
    if (!preset) {
      await store.write([], [{ account, kind: "routine", id, link: { ...link, state: "kept" } }]);
    } else if (row.change <= link.sentChange && textOf(preset) !== textOf(link.original)) {
      changed.push({ id, link, preset, row });
    }
  }
  if (!changed.length) return;

  const exerciseOf = await exercisesFor(
    store,
    server,
    account,
    changed.map(({ preset }) => preset),
  );
  for (const { id, link, preset, row } of changed) {
    const old = row.value as Routine;
    if (old.sport !== "lift") continue;
    const exercises = exerciseOf(preset, old);
    if (!exercises) continue;
    const { routine, starts } = fromPreset(preset, exercises, id);
    const value = { ...routine, folder: old.folder };
    const isSame = textOf(value) === textOf(old);
    // False when the person edited it meanwhile. Then theirs stays, and nothing of this is written
    await store.write(
      [
        ...(isSame ? [] : [{ kind: "routine" as const, id, value, ifChange: row.change }]),
        ...startChanges(phone, id, starts),
      ],
      [
        {
          account,
          kind: "routine",
          id,
          link: { ...link, sentChange: row.change + (isSame ? 0 : 1), original: preset },
        },
      ],
    );
  }
}

/** Runs after our own changes are sent. */
export async function pullPlan(
  store: LocalStore,
  server: SyncServer,
  account: string,
  today: string,
): Promise<void> {
  const phone = await snapshot(store, account);
  let read: Promise<WorkoutPreset[]> | undefined;
  const presets = () => (read ??= server.presets());
  await pullActivePlan(store, server, account, today, phone, presets);
  await followPresets(store, server, account, phone, presets);
}
