/**
 * Health Connect has one record for each finished workout of this phone. We keep the ids that we
 * wrote for a day, and delete only those before we write the day again.
 */
import {
  deleteRecordsByUuids,
  getGrantedPermissions,
  getSdkStatus,
  type HealthConnectRecord,
  initialize,
  insertRecords,
  openHealthConnectSettings,
  type Permission,
  readRecords,
  requestPermission,
  SdkAvailabilityStatus,
} from "react-native-health-connect";
import { entryOf } from "../cardio/services/record";
import type { Record_ } from "../cardio/services/types";
import { CARDIO } from "../cardio/switch";
import { addLog } from "../log";
import { originalOf } from "../sync/reconcile";
import {
  cardioAsWorkout,
  type HealthWorkout,
  overlapFraction,
  toHealthRecords,
} from "./healthRecords";
import type { HealthServices } from "./healthTypes";
import type { Change, LinkChange, LocalStore } from "./store/storeTypes";
import { replacements } from "./store/backup";
import { isWorkout } from "./workoutRow";

/** What a write of goes on to Health Connect. */
const isWritten = (kind: string) => kind === "workout" || (CARDIO && kind === "cardio");
/** As in `app.config.ts`. */
const OWN_APP = "app.sparkylifting";
const SWITCH = { kind: "setting", id: "health" } as const;
const DAY = 86_400_000;
/** From this much of a workout on, another app's record is the same workout. */
const SAME = 0.8;

/** The clientRecordIds that we wrote for a day, or may have written. */
type Written = { session: string[]; distance: string[] };

const has = (granted: Awaited<ReturnType<typeof getGrantedPermissions>>, p: Permission) =>
  granted.some((g) => g.accessType === p.accessType && g.recordType === p.recordType);
const WRITE: Permission = { accessType: "write", recordType: "ExerciseSession" };
const READ: Permission = { accessType: "read", recordType: "ExerciseSession" };
const DISTANCE: Permission = { accessType: "write", recordType: "Distance" };

class NoAnswer extends Error {}

/** A native call that never comes back must not hold up every later write. */
function soon<T>(call: Promise<T>): Promise<T> {
  return new Promise((done, fail) => {
    const timer = setTimeout(() => fail(new NoAnswer("Health Connect did not answer")), 30_000);
    void call.then(done, fail).finally(() => clearTimeout(timer));
  });
}

/**
 * Deletes our records and gives the ids that stay. Health Connect can refuse a whole call for one id
 * that isn't there, as after an insert that failed, or without the permission. Then one by one.
 */
async function remove(type: "ExerciseSession" | "Distance", ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  try {
    await soon(deleteRecordsByUuids(type, [], ids));
    return [];
  } catch (error) {
    if (error instanceof NoAnswer) throw error;
    const left: string[] = [];
    for (const id of ids) {
      try {
        await soon(deleteRecordsByUuids(type, [], [id]));
      } catch (one) {
        if (one instanceof NoAnswer) throw one;
        left.push(id);
      }
    }
    return left;
  }
}

/** All sessions that began between the two times, of every app. */
async function sessionsBetween(from: number, to: number) {
  const found = [];
  let pageToken: string | undefined;
  do {
    const page = await soon(
      readRecords("ExerciseSession", {
        timeRangeFilter: {
          operator: "between",
          startTime: new Date(from).toISOString(),
          endTime: new Date(to).toISOString(),
        },
        ...(pageToken && { pageToken }),
      }),
    );
    found.push(...page.records);
    pageToken = page.pageToken;
  } while (pageToken);
  return found;
}

const othersOf = async (from: number, to: number) =>
  (await sessionsBetween(from, to)).filter((r) => r.metadata?.dataOrigin !== OWN_APP);

/** The finished workouts of the day that were made on this phone. */
async function ownWorkouts(store: LocalStore, date: string): Promise<HealthWorkout[]> {
  const pulled = new Set(
    (await store.links()).flatMap(({ kind, id, link }) => {
      const original = link && originalOf(link);
      return isWritten(kind) && (original?.pulled || original?.entry) ? [id] : [];
    }),
  );
  const cardio = CARDIO ? await store.list<Record_>("cardio") : [];
  return [
    ...(await store.workoutsSince(date)).filter(isWorkout),
    ...cardio.filter((e) => !e.watch).map((e) => cardioAsWorkout(entryOf(e))),
  ].filter((w) => w.date === date && !pulled.has(w.id));
}

/** The clientRecordId of a workout's session begins so. */
const sessionOf = (w: HealthWorkout) => `sparky-exercise-${w.id}-session-`;

/**
 * The workouts that no other app has recorded, and the sessions of ours that are there for any of
 * them. Those can be unknown to us, as after a new install.
 */
async function lookUp(workouts: HealthWorkout[]) {
  if (workouts.length === 0) return { free: [], there: [] };
  const starts = workouts.map((w) => Date.parse(w.startedAt));
  const ends = workouts.map((w) => Date.parse(w.finishedAt));
  // One that covers ours can have begun long before it
  const found = await sessionsBetween(Math.min(...starts) - DAY, Math.max(...ends));
  const others = found.filter((r) => r.metadata?.dataOrigin !== OWN_APP);
  const there = found.flatMap((r) => {
    const id = r.metadata?.dataOrigin === OWN_APP ? r.metadata.clientRecordId : undefined;
    return id && workouts.some((w) => id.startsWith(sessionOf(w))) ? [id] : [];
  });
  const free = workouts.filter((w) => {
    const window = { start: new Date(w.startedAt), end: new Date(w.finishedAt) };
    return !others.some(
      (o) =>
        overlapFraction(window, { start: new Date(o.startTime), end: new Date(o.endTime) }) >= SAME,
    );
  });
  return { free, there };
}

async function write(store: LocalStore, date: string): Promise<void> {
  await soon(initialize());
  const granted = await soon(getGrantedPermissions());
  if (!has(granted, WRITE)) return;
  const id = `health:${date}`;
  const before = (await store.get<Written>("setting", id)) ?? { session: [], distance: [] };
  const own = await ownWorkouts(store, date);
  // Without reading we can't tell what another app has recorded. So only the workouts that already
  // have a record are written again, and no new one.
  const { free, there } = has(granted, READ)
    ? await lookUp(own)
    : {
        free: own.filter((w) => before.session.some((one) => one.startsWith(sessionOf(w)))),
        there: [],
      };

  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const version = Date.now();
  const records = free.map((w) => toHealthRecords(w, version, zone));
  const sessions = records.map((r) => r.session);
  const distances = has(granted, DISTANCE) ? records.flatMap((r) => r.distance ?? []) : [];
  const idsOf = (list: HealthConnectRecord[]) => list.map((r) => r.metadata!.clientRecordId!);
  const now: Written = { session: idsOf(sessions), distance: idsOf(distances) };
  const keep = async (value: Written) => {
    const isEmpty = value.session.length + value.distance.length === 0;
    await store.write([{ kind: "setting", id, value: isEmpty ? null : value }]);
  };
  const old: Written = {
    session: [...new Set([...before.session, ...there])],
    // A swim has a distance beside its session, under the same name
    distance: [
      ...new Set([
        ...before.distance,
        ...there
          .filter((one) => own.some((w) => w.sport === "swim" && one.startsWith(sessionOf(w))))
          .map((one) => one.replace("-session-", "-distance-")),
      ]),
    ],
  };

  // The new ids are saved before they are written, so a stop halfway leaves nothing that we lost
  await keep({
    session: [...old.session, ...now.session],
    distance: [...old.distance, ...now.distance],
  });
  const left = await remove("ExerciseSession", old.session);
  // One that is there and stays would be there twice
  if (left.some((one) => there.includes(one))) throw new Error("A record could not be deleted");
  const distanceLeft = await remove("Distance", old.distance);
  if (sessions.length) await soon(insertRecords(sessions));
  if (distances.length) await soon(insertRecords(distances));
  // Also those that were not deleted, for the next run
  await keep({
    session: [...left, ...now.session],
    distance: [...distanceLeft, ...now.distance],
  });
}

export function liveHealth(store: LocalStore): HealthServices {
  /** One after another, so that two calls don't both write a workout. */
  let last: Promise<unknown> = Promise.resolve();
  const isOn = async () => (await store.get<boolean>(SWITCH.kind, SWITCH.id)) === true;
  const isThere = async () =>
    (await getSdkStatus()) === SdkAvailabilityStatus.SDK_AVAILABLE && (await initialize());
  const access = async () => {
    if (!(await isThere())) return "missing";
    // The distance is welcome and not needed
    const granted = await getGrantedPermissions();
    return has(granted, WRITE) && has(granted, READ) ? "allowed" : "refused";
  };
  return {
    isOn,
    access,
    turnOn: async () => {
      if (!(await isThere())) return "missing";
      await requestPermission([WRITE, READ, DISTANCE]);
      if ((await access()) !== "allowed") return "refused";
      await store.write([{ ...SWITCH, value: true }]);
      return "on";
    },
    turnOff: async () => void (await store.write([{ ...SWITCH, value: null }])),
    openSettings: () => openHealthConnectSettings(),
    writeDay: (date) => {
      const run = last.then(async () => {
        if (await isOn()) await write(store, date);
      });
      last = run.catch(() => {});
      return run;
    },
    otherAppWrites: async () => {
      await initialize();
      if (!has(await getGrantedPermissions(), READ)) return false;
      const now = Date.now();
      // Older ones can't be read
      return (await othersOf(now - 30 * DAY, now)).some((r) =>
        r.metadata?.clientRecordId?.startsWith("sparky-exercise-"),
      );
    },
  };
}

const dayOf = (value: unknown) => (value as { date?: unknown } | null | undefined)?.date;

/** Whether this write brings in or keeps up a workout that was made elsewhere. */
const isPulled = (id: string, links: LinkChange[] = []) =>
  links.some(({ kind, id: of, link }) => {
    const original = link && originalOf(link);
    return isWritten(kind) && of === id && !!(original?.pulled || original?.entry);
  });

/**
 * The store that writes the day of a workout into Health Connect after each write of one: a finish,
 * a change, a delete, an Undo and a correction from the web. Nothing waits for it.
 */
export function writingHealth(
  store: LocalStore,
  health: Pick<HealthServices, "writeDay">,
): LocalStore {
  const follow = (days: unknown[]) => {
    for (const day of new Set(days)) {
      if (typeof day !== "string") continue;
      void health.writeDay(day).catch((error: unknown) => {
        addLog(`[Lifting] Could not write to Health Connect: ${error}`, "WARNING");
      });
    }
  };
  return {
    ...store,
    write: async (changes: Change[], links?: LinkChange[]) => {
      const own = changes.filter((c) => isWritten(c.kind) && !isPulled(c.id, links));
      // The day before the change, which a delete no longer says. A new workout has none, and its
      // write goes on at once, with the values as they are now.
      const old = own.filter((c) => c.ifChange !== 0);
      let given = changes;
      let days: unknown[] = own.map((c) => dayOf(c.value));
      if (old.length) {
        const file = replacements();
        given = structuredClone(changes);
        const rows = await Promise.all(old.map((c) => store.get(c.kind, c.id).catch(() => null)));
        // The old day first, so that a stop between the two leaves no second record
        days = [...rows.map(dayOf), ...days];
        // A copy replaced the file meanwhile, and this write was meant for the old one
        if (replacements() !== file) return false;
      }
      // Also after a write that throws, which may still be saved
      let saved = true;
      try {
        saved = await store.write(given, links);
        return saved;
      } finally {
        if (saved) follow(days);
      }
    },
  };
}
