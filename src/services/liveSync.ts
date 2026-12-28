/**
 * Runs the sync by itself. There is at most one run and one timer, and no run of its own accord
 * begins while a workout is running.
 */
import { addNetworkStateListener } from "expo-network";
import { AppState } from "react-native";
import { momentOf } from "../core/body";
import { CARDIO } from "../cardio/switch";
import { addLog } from "../log";
import { connectionChanged, realServer } from "../sync/server";
import { pullWorkouts } from "../sync/pullWorkouts";
import { syncOnce } from "../sync/syncOnce";
import type { SyncServer } from "../sync/syncTypes";
import type { ConnectionServices } from "./connectionTypes";
import { replacements } from "./store/backup";
import type { Change, Kind, LocalStore } from "./store/storeTypes";
import type { SyncServices, SyncStatus } from "./syncTypes";

/** What the server gets. A tick in a running workout writes none of these. */
const SENT: readonly Kind[] = ["workout", "routine", "plan", "own-exercise"];
/** What Settings counts as workouts. */
const counted = (): Kind[] => (CARDIO ? ["workout", "cardio"] : ["workout"]);
const isCounted = (kind: Kind) => counted().includes(kind);
/** So ten edits make one run. */
const AFTER_AN_EDIT = 2000;
const MINUTE = 60_000;
const LONGEST_PAUSE = 15;
const MOST_IN_A_ROW = 50;

/** The status of the server's answer, or null when there was none. */
function statusOf(error: unknown): number | null {
  const status = (error as { statusCode?: unknown } | null | undefined)?.statusCode;
  return typeof status === "number" ? status : null;
}

/** One run at a time on this phone, also while a store that was opened anew takes over. */
let lastRun: Promise<unknown> = Promise.resolve();

export interface LiveSync extends SyncServices {
  /** Reads the whole history of the server now. True without an account. */
  readHistory(): Promise<boolean>;
  /** For the other services: a write of something that the server gets starts a run. */
  store: LocalStore;
  /** For the other services: a connect starts a run and a disconnect ends them. */
  connection: ConnectionServices;
  /**
   * For as long as the app shows these services: runs at once, when the app comes back to the
   * front and when the connection returns. Returns how to end it, with every timer.
   */
  listen(): () => void;
}

export function liveSync(
  store: LocalStore,
  connection: ConnectionServices,
  server: (account: string) => SyncServer = realServer,
): LiveSync {
  let status: SyncStatus = { state: "off", sent: 0, total: 0 };
  const listeners = new Set<{ tell: () => void }>();
  /** Who wants the next run. */
  let want: "app" | "person" | null = null;
  let loop: Promise<void> | null = null;
  let timer: { id: ReturnType<typeof setTimeout>; isPause: boolean } | null = null;
  let failures = 0;
  /** A run waits for the end of the workout. */
  let isHeld = false;
  /** One more for every connect and disconnect. A run of an earlier one changes nothing. */
  let connections = 0;
  let isGone = false;

  function show(change: Partial<SyncStatus>): void {
    const next = { ...status, ...change };
    if (next.state === status.state && next.sent === status.sent && next.total === status.total) {
      return;
    }
    status = next;
    listeners.forEach(({ tell }) => tell());
  }

  /** The error itself isn't logged, because its text could have the address or the key. */
  function log(error: unknown): void {
    const code = statusOf(error);
    const what =
      code !== null
        ? `the server answered ${code}`
        : error instanceof Error
          ? error.name
          : "unknown error";
    addLog(`[Lifting] The sync stopped: ${what}`, "WARNING");
  }

  /** After a connect or disconnect since `of`, only the total is still true. */
  async function count(account: string | null, of = connections): Promise<void> {
    try {
      // In one read, because there can be a `kept` link for every workout of the server
      const changes = new Map(
        (await store.rows()).flatMap((r) =>
          isCounted(r.kind) && !r.deleted ? [[r.id, r.change] as const] : [],
        ),
      );
      const total = changes.size;
      const waiting =
        account === null
          ? []
          : (await Promise.all(counted().map((kind) => store.waiting(account, kind)))).flat();
      const notThere = new Set(waiting.filter((w) => !w.deleted).map((w) => w.id));
      // A `kept` one never waits. It is there only as it came from the server: the server has it,
      // and the phone never changed it.
      for (const { account: of, kind, id, link } of account === null ? [] : await store.links()) {
        if (of !== account || !isCounted(kind) || link?.state !== "kept") continue;
        const change = changes.get(id);
        if (change !== undefined && (link.serverId === null || change !== 1)) notThere.add(id);
      }
      const sent = account === null ? 0 : total - notThere.size;
      show(of === connections ? { total, sent } : { total });
    } catch (error) {
      log(error);
    }
  }

  function clearTimer(): void {
    if (timer) clearTimeout(timer.id);
    timer = null;
  }

  function later(ms: number, isPause: boolean): void {
    clearTimer();
    if (isGone) return;
    timer = {
      id: setTimeout(() => {
        timer = null;
        void start("app");
      }, ms),
      isPause,
    };
  }

  function pause(): void {
    // What the person asked for during the run still follows it
    if (want === "app") want = null;
    show({ state: "paused" });
    later(Math.min(2 ** failures, LONGEST_PAUSE) * MINUTE, true);
    failures += 1;
  }

  function failed(error: unknown): void {
    log(error);
    const code = statusOf(error);
    if (code !== 401 && code !== 403) return pause();
    if (want === "app") want = null;
    clearTimer();
    show({ state: code === 401 ? "key" : "readonly" });
  }

  /**
   * For a run that begins now. True once these services are gone, or a copy replaced the file, so
   * an old answer must not mark a row there as sent.
   */
  function staleness(): () => boolean {
    const file = replacements();
    return () => isGone || file % 2 === 1 || replacements() !== file;
  }

  /** Makes no request once the account is another one, or the run is stale. */
  function serverFor(account: string, isStale: () => boolean): SyncServer {
    const real = server(account);
    const guarded = Object.entries(real).map(([name, call]) => [
      name,
      async (...args: unknown[]) => {
        const isSame = (await connection.account()) === account;
        if (!isSame || isStale()) throw connectionChanged();
        return (call as (...a: unknown[]) => unknown)(...args);
      },
    ]);
    return Object.fromEntries(guarded) as SyncServer;
  }

  /** The store that a run writes through. */
  const forRun = (isStale: () => boolean): LocalStore => ({
    ...store,
    write: async (changes, links) => {
      if (isStale()) throw new Error("The file or these services are another one");
      return store.write(changes, links);
    },
  });

  /** One run, or none. `inARow`: the runs before it that left more to do. */
  async function once(inARow: number): Promise<number> {
    const account = await connection.account();
    // Taken here, so that all calls until now are this run
    const by = want;
    want = null;
    const of = connections;
    await count(account, of);
    if (isGone || of !== connections) return 0;
    if (account === null) {
      clearTimer();
      isHeld = false;
      show({ state: "off" });
      return 0;
    }
    if (by === "app") {
      if (status.state === "key" || status.state === "readonly") return 0;
      if ((await store.get("running", "current")) !== null) {
        isHeld = true;
        if (status.state === "off" || status.state === "running") show({ state: "paused" });
        return 0;
      }
    }
    isHeld = false;
    // It sees every write until now
    clearTimer();
    show({ state: "running" });
    try {
      const today = momentOf(new Date()).day;
      const isStale = staleness();
      const { more } = await syncOnce(forRun(isStale), serverFor(account, isStale), account, today);
      await count(account, of);
      if (isGone || of !== connections) return 0;
      if (!more) {
        failures = 0;
        show({ state: "done" });
        return 0;
      }
      if (inARow + 1 >= MOST_IN_A_ROW) {
        pause();
        return 0;
      }
      want ??= "app";
      return inARow + 1;
    } catch (error) {
      await count(account, of);
      if (!isGone && of === connections) failed(error);
      return 0;
    }
  }

  async function runs(): Promise<void> {
    let inARow = 0;
    while (want && !isGone) {
      const turn = lastRun.then(() => once(inARow));
      lastRun = turn.catch(() => {});
      try {
        inARow = await turn;
      } catch (error) {
        // The phone couldn't be read
        want = null;
        failed(error);
      }
    }
    loop = null;
  }

  function start(by: "app" | "person"): Promise<void> {
    if (isGone) return Promise.resolve();
    want = by === "person" ? by : (want ?? by);
    loop ??= runs();
    return loop;
  }

  /** The start, the front and a connection that returns don't wait for the end of a pause. */
  const wake = () => void start("app");

  /** Reads every page anew, because a quick pass can miss an older workout that was added. */
  async function readAll(): Promise<void> {
    const account = await connection.account();
    if (account === null) return;
    const isStale = staleness();
    const own = forRun(isStale);
    const id = `pull:${account}`;
    const state = await own.get<{ complete: boolean; later: string[] }>("setting", id);
    const value = { ...(state ?? { complete: false, later: [] }), day: undefined };
    await own.write([{ kind: "setting", id, value }]);
    const today = momentOf(new Date()).day;
    for (let run = 0; run < MOST_IN_A_ROW; run += 1) {
      const { more } = await pullWorkouts(own, serverFor(account, isStale), account, today);
      if (!more) return;
    }
    throw new Error("The history has no end");
  }

  async function written(changes: Change[]): Promise<void> {
    const isSent = changes.some((c) => SENT.includes(c.kind) || (CARDIO && c.kind === "cardio"));
    const isEnd = changes.some((c) => c.kind === "running" && c.value === null);
    if (!isSent && !(isEnd && isHeld)) return;
    if (isEnd) isHeld = false;
    // A pause ends with a run that sends this too
    if (!timer?.isPause) later(AFTER_AN_EDIT, false);
    if (changes.some((c) => isCounted(c.kind))) {
      const of = connections;
      await count(await connection.account(), of);
    }
  }

  /** Another connection: what a run of the one before says doesn't count. */
  function renew(): void {
    connections += 1;
    failures = 0;
    want = null;
    isHeld = false;
    clearTimer();
  }

  return {
    now: () => start("person"),
    readHistory: () => {
      // After the run that is going, and no run of its own beside it
      const turn = lastRun.then(readAll);
      lastRun = turn.catch(() => {});
      return turn.then(
        () => true,
        (error: unknown) => {
          log(error);
          return false;
        },
      );
    },
    status: () => status,
    onChange: (tell) => {
      const listener = { tell };
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    store: {
      ...store,
      write: async (changes, links) => {
        // Also after a write that throws, which may still be saved
        try {
          return await store.write(changes, links);
        } finally {
          void written(changes).catch(log);
        }
      },
    },
    connection: {
      ...connection,
      connect: async (address, apiKey) => {
        const result = await connection.connect(address, apiKey);
        if (result.ok) {
          renew();
          show({ state: "paused" });
          void start("app");
        }
        return result;
      },
      disconnect: async () => {
        await connection.disconnect();
        renew();
        show({ state: "off", sent: 0 });
      },
    },
    listen: () => {
      isGone = false;
      const front = AppState.addEventListener("change", (state) => {
        if (state === "active") wake();
      });
      let isOnline: boolean | undefined;
      let network: { remove: () => void } | undefined;
      try {
        network = addNetworkStateListener(({ isConnected }) => {
          if (isConnected && isOnline !== true) wake();
          isOnline = isConnected;
        });
      } catch (error) {
        log(error);
      }
      wake();
      return () => {
        isGone = true;
        want = null;
        clearTimer();
        front.remove();
        try {
          network?.remove();
        } catch (error) {
          log(error);
        }
      };
    },
  };
}
