/** Finds the exercises that a person uses on the server, or creates them there once. */
import { animationUri } from "../catalog/media";
import { byId } from "../catalog/types";
import type { CatalogExercise, Metric } from "../catalog/types";
import { matchExercise, matchServer, OUR_SOURCE } from "../core/match";
import type { ServerExercise } from "../core/match";
import { poolExercise, poolPartOf, type PoolExercise } from "../core/poolSession";
import { isPool, type OwnExercise, type Routine } from "../core/routineTypes";
import { toOwn, toServerMuscles } from "../core/serverMuscles";
import type { WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import { newUuid } from "../newUuid";
import type { Link, LocalStore } from "../services/store/storeTypes";
import { cardioKeys } from "./cardioValues";
import { ApiError } from "./http";
import { poolKeys } from "./poolPreset";
import type { LiftingExercisePayload } from "./serverTypes";
import type { SyncServer } from "./syncTypes";

/** The kind of every link here. One from the catalog has a link and no row. */
const KIND = "own-exercise";
/**
 * Two exercises of the server can be one of ours. The second has a link with this and the server's
 * id after the key, and only reading goes by it. No key has it.
 */
const ALSO = "+";

/** A part of the pool. Its id is its `source_id`, one for a swim and one for water polo. */
type InPool = PoolExercise & { id: string; equipment: string[] };
type Exercise = CatalogExercise | OwnExercise | InPool;

function inPool(key: string): InPool | undefined {
  const part = poolPartOf(key);
  if (!part) return undefined;
  const sport = key.endsWith(":polo") ? "polo" : "swim";
  return { ...poolExercise(part, sport), id: key, equipment: [] };
}

export type ExerciseIds = {
  /** Null when the server doesn't have it. */
  serverIdOf(key: string): string | null;
  keyOf(serverId: string): string | null;
};

const linksOf = async (store: LocalStore, account: string) =>
  (await store.links()).filter((one) => one.account === account && one.kind === KIND);

/** As the links are now. A later link needs a new call. */
export async function exerciseIds(store: LocalStore, account: string): Promise<ExerciseIds> {
  const serverIds = new Map<string, string>();
  const keys = new Map<string, string>();
  for (const { id, link } of await linksOf(store, account)) {
    if (link?.state !== "linked" || link.serverId === null) continue;
    const [key, also] = id.split(ALSO) as [string, string?];
    if (also === undefined) serverIds.set(key, link.serverId);
    keys.set(link.serverId, key);
  }
  return {
    serverIdOf: (key) => serverIds.get(key) ?? null,
    keyOf: (serverId) => keys.get(serverId) ?? null,
  };
}

/** Every key in a routine or a workout, once. */
async function usedKeys(store: LocalStore): Promise<Set<string>> {
  const routines = await store.list<Routine>("routine");
  const workouts = await store.list<WorkoutRecord>("workout");
  const inRoutines = routines.flatMap((r) =>
    isPool(r) ? poolKeys(r) : r.exercises.map((e) => e.catalogId ?? e.ownId),
  );
  const inWorkouts = workouts.flatMap((w) => w.exercises.map((e) => e.key));
  const keys = [...inRoutines, ...inWorkouts, ...(await cardioKeys(store))];
  return new Set(keys.filter((key) => key !== null));
}

const MODALITY: Record<Metric, NonNullable<LiftingExercisePayload["modality"]>> = {
  weight: "weight_reps",
  reps: "reps_only",
  duration: "duration",
  distance: "duration_distance",
};

function modalityOf({ metrics }: CatalogExercise) {
  // We count a carry or a weighted plank in seconds.
  if (metrics.includes("weight") && !metrics.includes("reps")) return "weight_duration";
  const metric = (["weight", "reps", "distance"] as const).find((one) => metrics.includes(one));
  return MODALITY[metric ?? "duration"];
}

function toPayload(exercise: Exercise): LiftingExercisePayload {
  const { id, name, equipment } = exercise;
  const same = { name, source_id: id, equipment: [...equipment], description: null };
  // Without muscles, else SparkyFitness would count its sets like those of a gym exercise
  if ("healthActivityType" in exercise) {
    return {
      ...same,
      category: "cardio",
      modality: "duration_distance",
      health_activity_type: exercise.healthActivityType,
      primary_muscles: [],
      secondary_muscles: [],
    };
  }
  if ("metric" in exercise) {
    return {
      ...same,
      category: "strength",
      modality: MODALITY[exercise.metric],
      primary_muscles: toServerMuscles(exercise.muscles?.main ?? []),
      secondary_muscles: toServerMuscles(exercise.muscles?.helping ?? []),
    };
  }
  return {
    ...same,
    category: exercise.category,
    modality: modalityOf(exercise),
    primary_muscles: toServerMuscles(exercise.primary),
    secondary_muscles: toServerMuscles(exercise.secondary),
    instructions: [...exercise.steps],
  };
}

/** Null for an own exercise, and when the file can't be read: the exercise matters more. */
async function pictureOf(exercise: Exercise): Promise<string | null> {
  if ("metric" in exercise || "healthActivityType" in exercise) return null;
  try {
    return await animationUri(exercise.id);
  } catch {
    addLog(`[Lifting] Could not read the animation of ${exercise.id}`, "WARNING");
    return null;
  }
}

/** Null when the server refuses it, also without its picture, or has it hidden. */
async function create(
  server: SyncServer,
  payload: LiftingExercisePayload,
  picture: string | null,
): Promise<ServerExercise | null> {
  for (const image of picture === null ? [null] : [picture, null]) {
    try {
      return await server.createExercise(payload, image);
    } catch (error) {
      const status = error instanceof ApiError ? error.statusCode : null;
      if (status === 400 || status === 413) continue;
      if (status !== null && status !== 409) throw error;
      // It may be there: another phone made it, or only the answer was lost.
      const made = (await server.exercises()).find(
        (s) => s.source === OUR_SOURCE && s.source_id === payload.source_id,
      );
      if (made) return made;
      // It has our `source_id` and isn't in the list, so somebody hid it there. Trying again would
      // stop every later run here.
      if (status === 409) return null;
      throw error;
    }
  }
  return null;
}

/**
 * Gives every exercise in a routine or a workout its link. The link is saved before each create, so
 * that a run that stops anywhere makes no second exercise: the next one looks on the server first.
 */
export async function pushExercises(
  store: LocalStore,
  server: SyncServer,
  account: string,
): Promise<void> {
  const links = await linksOf(store, account);
  // `links` leaves these out, and without a link we would send the exercise again.
  const unreadable = (await store.unreadable([KIND])).filter((u) => u.link?.account === account);
  const done = new Set([
    ...links.filter((l) => l.link?.state === "linked" || l.link?.state === "kept").map((l) => l.id),
    ...unreadable.map((u) => u.id),
  ]);
  const own = new Map((await store.list<OwnExercise>(KIND)).map((e) => [e.id, e]));
  // Without an exercise there is nothing to send, as for one that the server deleted.
  const missing = [...(await usedKeys(store))]
    .filter((key) => !done.has(key))
    .map((key) => byId(key) ?? own.get(key) ?? inPool(key))
    .filter((e) => e !== undefined);
  if (!missing.length) return;

  const there = await server.exercises();
  const taken = new Set([...links, ...unreadable].map((l) => l.link?.serverId));
  const save = (id: string, link: Pick<Link, "serverId" | "state" | "original">) =>
    store.write(
      [],
      [{ account, kind: KIND, id, link: { ...link, sentChange: 0, revision: null } }],
    );

  for (const exercise of missing) {
    const { id } = exercise;
    // One that we made for another own exercise or for the pool is only for that one, whatever
    // its name. A part takes no other: one with muscles would make its sets count as gym sets.
    const free = there.filter((s) => {
      if (taken.has(s.id)) return false;
      const madeFor = s.source === OUR_SOURCE ? (s.source_id ?? "") : null;
      if ("healthActivityType" in exercise) return madeFor === id;
      return madeFor === null || madeFor === id || !(own.has(madeFor) || inPool(madeFor));
    });
    const match = "healthActivityType" in exercise ? null : matchExercise(exercise, free);
    let theirs =
      match === null
        ? (free[0] ?? null)
        : match.kind === "none"
          ? null
          : free.find((s) => s.id === match.serverId)!;
    if (!theirs) {
      const payload = toPayload(exercise);
      await save(id, { serverId: null, state: "sending", original: payload });
      theirs = await create(server, payload, await pictureOf(exercise));
      // It can be taken when another key was linked to it by its name, before this one was here.
      if (!theirs || taken.has(theirs.id)) {
        await save(id, { serverId: null, state: "kept", original: payload });
        continue;
      }
    }
    taken.add(theirs.id);
    await save(id, { serverId: theirs.id, state: "linked", original: theirs });
  }
}

/** Which of ours it is: one that we made it for, one of the catalog, or an own one by its name. */
function ourKey(s: ServerExercise, own: OwnExercise[], unreadable: Set<string>): string | null {
  const madeFor = s.source === OUR_SOURCE ? s.source_id : null;
  const isOurs = (key: string) =>
    !!inPool(key) || unreadable.has(key) || own.some((e) => e.id === key);
  if (madeFor !== null && isOurs(madeFor)) {
    return madeFor;
  }
  return matchServer(s)?.id ?? own.find((e) => matchExercise(e, [s]).kind !== "none")?.id ?? null;
}

/**
 * Gives each of these a key and a link, for the workouts that come from the server. One that has a
 * link stays as it is.
 */
export async function bringExercises(
  store: LocalStore,
  account: string,
  server: ServerExercise[],
): Promise<void> {
  const links = await linksOf(store, account);
  const unreadable = await store.unreadable([KIND]);
  const unreadLinks = unreadable.filter((u) => u.link?.account === account);
  const unreadRows = new Set(unreadable.filter((u) => u.link === null).map((u) => u.id));
  const linked = new Set([...links, ...unreadLinks].map((l) => l.link?.serverId));
  // A key whose link has a server id, or can't be read, keeps it
  const taken = new Set([
    ...links.filter((l) => l.link?.serverId != null).map((l) => l.id),
    ...unreadLinks.map((u) => u.id),
  ]);
  const own = (await store.list<OwnExercise>(KIND)).sort(
    (a, b) => Number(!!a.deleted) - Number(!!b.deleted),
  );

  // Ours first, so that the key stays with the one that we send to
  const ours = (s: ServerExercise) => Number(s.source === OUR_SOURCE);
  for (const theirs of [...server].sort((a, b) => ours(b) - ours(a))) {
    if (linked.has(theirs.id)) continue;
    let key = ourKey(theirs, own, unreadRows);
    const changes = [];
    if (key === null) {
      const made = toOwn(theirs, newUuid());
      key = made.id;
      own.push(made);
      changes.push({ kind: KIND, id: key, value: made } as const);
    }
    const id = taken.has(key) ? `${key}${ALSO}${theirs.id}` : key;
    const link: Link = {
      serverId: theirs.id,
      state: "linked",
      sentChange: 0,
      revision: null,
      original: theirs,
    };
    // In one write, so that it is there once
    await store.write(changes, [{ account, kind: KIND, id, link }]);
    linked.add(theirs.id);
    taken.add(key);
  }
}
