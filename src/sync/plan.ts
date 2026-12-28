/** Sends the plan of the phone as a workout plan of SparkyFitness, and keeps it the only active one. */
import type { Plan } from "../core/week";
import type { Link, LocalStore, Waiting } from "../services/store/storeTypes";
import { ApiError } from "./http";
import { asRequest, keepTheirs, type Known, OUR_NAME } from "./keepPlan";
import type { SaveWorkoutPlanPayload, WorkoutPlanTemplate } from "./serverTypes";
import type { SyncServer } from "./syncTypes";

const KIND = "plan";
const ID = "current";

type Content = {
  schedule_type: SaveWorkoutPlanPayload["schedule_type"];
  assignments?:
    | {
        day_of_week: number | null;
        session_index?: number | null | undefined;
        sort_order: number | null;
        workout_preset_id?: string | number | null | undefined;
        exercise_id?: string | null | undefined;
      }[]
    | undefined;
};

/** The create that we asked for, and the plans that the server had before it. */
type Sending = { body: SaveWorkoutPlanPayload; before: number[] };

/** `names` are of the routines by id. A routine without a preset is left out. */
export function toPlanBody(
  p: Plan,
  names: Record<string, string>,
  presetIdOf: (routineId: string) => string | null,
): SaveWorkoutPlanPayload {
  const sent = p.order.flatMap((id) => {
    const preset = presetIdOf(id);
    return preset === null ? [] : [{ id, preset }];
  });
  // As `core/week.ts` does, a plan on fixed days without any day goes in order.
  const onDays = p.mode === "fixed" ? sent.filter(({ id }) => p.weekday[id] !== undefined) : [];
  const isFixed = onDays.length > 0;
  return {
    plan_name: OUR_NAME,
    description: `${OUR_NAME}, ${p.daysPerWeek} ${p.daysPerWeek === 1 ? "day" : "days"} a week`,
    start_date: p.start,
    end_date: null,
    is_active: true,
    schedule_type: isFixed ? "weekly" : "sequential",
    // `prefill` would write planned workouts into the diary
    entry_mode: "prompt",
    assignments: (isFixed ? onDays : sent).map(({ id, preset }, i) => ({
      day_of_week: isFixed ? p.weekday[id]! : null,
      session_index: isFixed ? null : i + 1,
      session_name: names[id] ?? null,
      sort_order: i,
      workout_preset_id: preset,
      sets: [],
    })),
  };
}

/** The same kind of schedule, and the same presets on the same days or in the same order. */
function contentOf({ schedule_type, assignments = [] }: Content): string {
  const inOrder = [...assignments].sort(
    (a, b) =>
      (a.session_index ?? 0) - (b.session_index ?? 0) || (a.sort_order ?? 0) - (b.sort_order ?? 0),
  );
  const items = inOrder.map((a) => {
    const what = String(a.workout_preset_id ?? `exercise ${a.exercise_id}`);
    return schedule_type === "weekly" ? `${a.day_of_week} ${what}` : what;
  });
  if (schedule_type === "weekly") items.sort();
  return JSON.stringify([schedule_type, items]);
}

/** Also one that starts later, because it would be a second active plan then. */
const isActive = (p: WorkoutPlanTemplate, today: string) =>
  p.is_active && (!p.end_date || p.end_date >= today);

/** The plan of a create whose answer we never got. It may have been switched off since. */
function findSent(
  plans: WorkoutPlanTemplate[],
  { body: sent, before }: Sending,
): WorkoutPlanTemplate | undefined {
  const found = plans.filter(
    (p) =>
      // An older plan like ours isn't the one that we asked for
      !before.includes(p.id) &&
      p.plan_name === sent.plan_name &&
      p.start_date === sent.start_date &&
      contentOf(p) === contentOf(sent),
  );
  return found.find((p) => p.is_active) ?? found[0];
}

/** The plan as it is, only not active. Its assignments keep their ids. */
function switchedOff(p: WorkoutPlanTemplate): SaveWorkoutPlanPayload {
  return {
    plan_name: p.plan_name,
    description: p.description ?? "",
    start_date: p.start_date,
    end_date: p.end_date ?? null,
    is_active: false,
    schedule_type: p.schedule_type,
    entry_mode: p.entry_mode ?? "prompt",
    assignments: (p.assignments ?? []).map(asRequest),
  };
}

async function removeAt(server: SyncServer, serverId: string): Promise<void> {
  try {
    await server.removePlan(serverId);
  } catch (error) {
    if (!(error instanceof ApiError && error.statusCode === 404)) throw error;
  }
}

/**
 * Our body of the plan, and the routine of each preset. Null while a routine has to be sent first,
 * and when the server refused every one. `none`: no routine is left on the phone.
 */
async function bodyOf(
  store: LocalStore,
  account: string,
  plan: Plan,
): Promise<{ body: SaveWorkoutPlanPayload; routineOf: Map<string, string> } | "none" | null> {
  const links = new Map(
    (await store.links())
      .filter((l) => l.account === account && l.kind === "routine")
      .map((l) => [l.id, l.link]),
  );
  const names: Record<string, string> = {};
  const presets = new Map<string, string>();
  let isLeft = false;
  for (const id of new Set(plan.order)) {
    const routine = await store.get<{ name: string }>("routine", id);
    const link = links.get(id);
    if (!routine) continue;
    isLeft = true;
    if (link?.state === "kept") continue;
    if (link?.state !== "linked" || link.serverId === null) return null;
    names[id] = routine.name;
    presets.set(id, link.serverId);
  }
  if (!presets.size) return isLeft ? null : "none";
  const routineOf = new Map(
    [...links].flatMap(([id, link]) => (link?.serverId == null ? [] : [[link.serverId, id]])),
  );
  return { body: toPlanBody(plan, names, (id) => presets.get(id) ?? null), routineOf };
}

/**
 * Sends the plan when it waits. The link is saved before each create and delete, so that a run that
 * stops anywhere is finished by the next one. Other plans are only switched off before ours is linked.
 */
export async function pushPlan(
  store: LocalStore,
  server: SyncServer,
  account: string,
  today: string,
): Promise<void> {
  const waiting: Waiting | undefined = (await store.waiting(account, KIND)).find(
    (w) => w.id === ID,
  );
  if (!waiting) return;
  const write = (link: Link | null) => store.write([], [{ account, kind: KIND, id: ID, link }]);
  const linkAs = (
    state: Link["state"],
    serverId: string | null,
    sentChange: number,
    original: unknown,
  ): Link => ({ state, serverId, sentChange, original, revision: null });
  let link = waiting.link;

  if (link?.state === "sending") {
    const found = findSent(await server.plans(), link.original as Sending);
    link = found ? linkAs("linked", String(found.id), link.sentChange, found) : null;
    await write(link);
  }

  // A delete that was taken back is finished too, and the plan is made again.
  if (waiting.deleted || link?.state === "deleting") {
    if (link?.serverId != null) {
      await write({ ...link, state: "deleting" });
      await removeAt(server, link.serverId);
    }
    await write(null);
    if (waiting.deleted) return;
    link = null;
  }

  const row = await store.row(KIND, ID);
  if (!row || row.deleted) return;
  const { change } = row;
  const plan = row.value as Plan;
  const ours = await bodyOf(store, account, plan);
  if (!ours) return;
  if (ours === "none") {
    if (link?.state !== "linked" || link.serverId === null || change <= link.sentChange) return;
    const there = (await server.plans()).find((p) => String(p.id) === link.serverId);
    // What was added on the web stays in it, and the next routine turns it on again
    const saved = there?.is_active
      ? await server.savePlan(link.serverId, switchedOff(there), today)
      : there;
    const known = link.original as Known;
    const original = saved ? { ...saved, phoneLacks: known.phoneLacks } : known;
    await write(linkAs("linked", link.serverId, change, original));
    return;
  }
  const { body, routineOf } = ours;

  if (link?.state === "linked" && link.serverId !== null) {
    if (change <= link.sentChange) return;
    const { serverId } = link;
    const plans = await server.plans();
    const there = plans.find((p) => String(p.id) === serverId);
    // The person changed to another plan there, or ended theirs. It would be a second active one.
    const isReplaced = there && !isActive(there, today) && plans.some((p) => isActive(p, today));
    const known = link.original as Known;
    // Also ours, because a person can add to it on the web
    const theirs = there ? keepTheirs(body, plan, there, known, routineOf) : null;
    const sent = { ...(theirs?.body ?? body), is_active: !isReplaced };
    // A new session has an id only in the answer. Should that be lost, this says that we have it.
    if (there && theirs?.body.assignments.some((a) => a.id === undefined)) {
      const sending = [
        ...(known.sending ?? []),
        ...body.assignments.map((a) => String(a.workout_preset_id)),
      ];
      const original: Known = { ...there, phoneLacks: theirs.lacks, sending };
      await write({ ...link, original });
    }
    try {
      const saved = await server.savePlan(serverId, sent, today);
      const original = theirs ? { ...saved, phoneLacks: theirs.lacks } : saved;
      await write(linkAs("linked", serverId, change, original));
    } catch (error) {
      if (!(error instanceof ApiError && error.statusCode === 404)) throw error;
      await write({ ...link, state: "kept" });
    }
    return;
  }

  const plans = await server.plans();
  const active = plans.filter((p) => isActive(p, today));
  const same = active.find((p) => contentOf(p) === contentOf(body));
  // Before ours is linked or made, so that a run that stops here does this again.
  for (const other of active) {
    if (other !== same) await server.savePlan(String(other.id), switchedOff(other), today);
  }
  if (same) {
    await write(linkAs("linked", String(same.id), change, same));
    return;
  }
  const sending: Sending = { body, before: plans.map((p) => p.id) };
  await write(linkAs("sending", null, change, sending));
  const made = await server.savePlan(null, body, today);
  await write(linkAs("linked", String(made.id), change, made));
}
