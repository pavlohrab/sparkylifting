/** Sends the routines to SparkyFitness as presets. */
import type { ProgramStart } from "../core/programs";
import { isPool, type Routine } from "../core/routineTypes";
import { addLog } from "../log";
import type { Link, LocalStore } from "../services/store/storeTypes";
import { exerciseIds, type ExerciseIds } from "./exercises";
import { ApiError } from "./http";
import { poolKeys, toPoolPreset } from "./poolPreset";
import { routineIdIn, toPreset } from "./routineBody";
import type { WorkoutPreset } from "./serverTypes";
import type { SyncServer } from "./syncTypes";

const KIND = "routine";

type Presets = () => Promise<WorkoutPreset[]>;

/** Read at most once, and only when a routine needs it. */
function readOnce(server: SyncServer): Presets {
  let read: Promise<WorkoutPreset[]> | undefined;
  return () => (read ??= server.presets());
}

/** The preset that we made for a routine, by our mark. A copy that somebody made of it on the web
 * has the mark too, and it is newer. */
const madeFor = (presets: WorkoutPreset[], routineId: string) =>
  presets.filter((p) => routineIdIn(p.description) === routineId).sort((a, b) => a.id - b.id)[0];

const statusOf = (error: unknown) => (error instanceof ApiError ? error.statusCode : null);

const saveLink = (store: LocalStore, account: string, id: string, link: Link | null) =>
  store.write([], [{ account, kind: KIND, id, link }]);

/** Null while an exercise has no id on the server. */
function keysOnServer(routine: Routine, ids: ExerciseIds): string[] | null {
  const keys = isPool(routine)
    ? poolKeys(routine)
    : routine.exercises.map((e) => e.catalogId ?? e.ownId);
  const isKnown = (key: string | null): key is string =>
    key !== null && ids.serverIdOf(key) !== null;
  return keys.every(isKnown) ? keys : null;
}

/** The preset that the server has for a link, null when there is none to merge into. */
async function presetOf(presets: Presets, id: string, link: Link): Promise<WorkoutPreset | null> {
  // We don't know if our create arrived, so we don't know its id either
  if (link.state === "sending") return madeFor(await presets(), id) ?? null;
  const there = (await presets()).find((p) => String(p.id) === link.serverId);
  if (there) return there;
  // A delete that arrived leaves nothing. An edit goes on and gets the 404 of the server
  return link.state === "linked" ? (link.original as WorkoutPreset) : null;
}

async function pushOne(
  store: LocalStore,
  server: SyncServer,
  account: string,
  id: string,
  link: Link | null,
  ids: ExerciseIds,
  presets: Presets,
): Promise<void> {
  // The `change` and the value from one read, so an edit after it waits for the next run
  const row = await store.row(KIND, id);
  if (!row || row.deleted) return;
  const routine = row.value as Routine;
  const keys = keysOnServer(routine, ids);
  if (!keys) return;

  // It is there already when a copy from before it was sent is brought back. It is newer than the
  // copy and may have changes from the web, so neither side is written until an edit here
  const there = link ? null : madeFor(await presets(), id);
  if (there) {
    const serverId = String(there.id);
    const asItIs = { sentChange: row.change, revision: null, original: there };
    await saveLink(store, account, id, { ...asItIs, serverId, state: "linked" });
    return;
  }

  const starts: Record<string, ProgramStart> = {};
  for (const key of isPool(routine) ? [] : keys) {
    const start = await store.get<ProgramStart>("program", `${id}:${key}`);
    if (start) starts[key] = start;
  }
  // The newest one, else what somebody added on the web since our last answer would be lost
  const original = link && (await presetOf(presets, id, link));
  const serverIdOf = (key: string) => ids.serverIdOf(key)!;
  const body = isPool(routine)
    ? toPoolPreset(routine, serverIdOf, original, ids.keyOf)
    : toPreset({ routine, starts }, serverIdOf, original, ids.keyOf);
  const serverId = original ? String(original.id) : null;
  const sent = { sentChange: row.change, revision: null };
  if (serverId === null) {
    await saveLink(store, account, id, {
      ...sent,
      serverId,
      state: "sending",
      original: body,
    });
  }
  try {
    const answer = await server.savePreset(serverId, body);
    await saveLink(store, account, id, {
      ...sent,
      serverId: String(answer.id),
      state: "linked",
      original: answer,
    });
  } catch (error) {
    if (statusOf(error) !== 404 || serverId === null) throw error;
    await saveLink(store, account, id, { ...sent, serverId, state: "kept", original });
  }
}

/** A 400 is about this routine only. Its link stays, and the others are still sent. */
async function eachOne(id: string, work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    if (statusOf(error) !== 400) throw error;
    addLog(`[Lifting] The server refused the routine ${id}`, "WARNING");
  }
}

/** Sends the new and changed routines. Their exercises have to be on the server already. */
export async function pushRoutines(
  store: LocalStore,
  server: SyncServer,
  account: string,
): Promise<void> {
  const ids = await exerciseIds(store, account);
  const presets = readOnce(server);
  for (const { id, deleted, link } of await store.waiting(account, KIND)) {
    if (deleted) continue;
    await eachOne(id, () => pushOne(store, server, account, id, link, ids, presets));
  }
}

/** Removes the presets of deleted routines. The plan has to be sent first. */
export async function removeRoutines(
  store: LocalStore,
  server: SyncServer,
  account: string,
): Promise<void> {
  const presets = readOnce(server);
  for (const { id, deleted, link } of await store.waiting(account, KIND)) {
    if (!deleted || !link) continue;
    await eachOne(id, async () => {
      // As it is now, because an Undo can come while the ones before it are removed
      const row = await store.row(KIND, id);
      if (!row?.deleted) return;
      let { serverId } = link;
      if (link.state === "sending") {
        const made = madeFor(await presets(), id);
        serverId = made ? String(made.id) : null;
      }
      if (serverId !== null) {
        const deleting: Link = { ...link, serverId, state: "deleting", sentChange: row.change };
        await saveLink(store, account, id, deleting);
        try {
          await server.removePreset(serverId);
        } catch (error) {
          if (statusOf(error) !== 404) throw error;
        }
      }
      await saveLink(store, account, id, null);
    });
  }
}
