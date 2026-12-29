/** `CardioServices` over the store. */
import {
  CHECK,
  column,
  door,
  fit,
  easyId,
  judgeSession,
  length,
  locked,
  muscles,
  nameNow,
  notRested,
  planIds,
  planOpen,
  PROGRAMS,
  shutFor,
  suggest,
  swap,
  isHard,
  next,
  nextLength,
  nextSteady,
  programById,
  replay,
  sessionById,
  timer,
  type Feel,
  type Machine,
  type MuscleMinutes,
  type Muscle,
  type NextResult,
  type Opening,
  type Session,
  type Track,
  wayTo,
} from "../core";
import { WHY } from "../core/words";
import { isArea, momentOf, musclesOf, type Body, type Mark } from "../../core/body";
import { areasOf } from "../../core/bodyState";
import { markChanges, saidHurts, withMark } from "../../services/liveBody";
import { newUuid } from "../../newUuid";
import * as clock from "./clock";
import * as free from "./free";
import { flatNames } from "./flat";
import {
  dayNumber,
  endOf,
  entryOf,
  forLevels,
  forRules,
  kcal,
  saidPlaces,
  stepsUpTo,
  youOf,
} from "./record";
import type { CardioChange, CardioStore } from "./store";
import type {
  Added,
  CardioDeps,
  CardioServices,
  DayFacts,
  Finished,
  Marked,
  Record_,
  Running,
  RunStep,
  SavedCardio,
  Started,
  Undo,
  You,
} from "./types";

const YOU = { kind: "cardio-you", id: "you" } as const;
const RUN = { kind: "cardio-running", id: "running" } as const;
const TRIES = 5;
/** The muscles of a leg day. */
const LEGS: Muscle[] = ["quads", "hamstrings", "glutes", "calves", "adductors"];
/** A pain without a muscle closes for this many days. */
const UNMARKED_DAYS = 7;
const MACHINES: readonly string[] = ["tread", "ellip", "row", "bike", "climb", "run"];

/** A pain is never lost, also when the write fails once. */
const again = <T>(work: () => Promise<T>) => work().catch(() => work());

/** "Do as planned" was for the workout that is over now. */
function usedUp(you: You, id: string | undefined): You {
  if (!id || !you.asDone[id]) return you;
  const { [id]: _, ...asDone } = you.asDone;
  return { ...you, asDone };
}

/** A clock that ran out long before the save ended the workout then. */
function endedEarlier(r: Running, now: number): { endedAt?: string } {
  const ran = r.since === null ? now : r.since + (clock.total(r.steps) - r.at) * 1000;
  return now - ran > 60_000 ? { endedAt: new Date(ran).toISOString() } : {};
}

export function liveCardio(store: CardioStore, deps: CardioDeps = {}): CardioServices {
  const now = deps.now ?? Date.now;
  const newId = deps.newId ?? newUuid;
  /** `after`: the other stamp, which stays the older one also when the phone clock was set back. */
  const stamp = (after?: { at: number } | null) => ({
    day: dayNumber(momentOf(new Date(now())).day),
    at: Math.max(now(), (after?.at ?? 0) + 1),
  });

  /** What a pain leaves on the person: the chest closes, and head and "other" have no muscle. */
  function told(you: You, where: string | null | undefined): You {
    if (where === "chest-pain") return { ...you, warning: stamp(you.doctor) };
    if (where !== "head" && where !== "other") return you;
    const { day } = stamp();
    if (you.lost.some((p) => p.area === where && p.day === day)) return you;
    return { ...you, lost: [...you.lost, { area: where, day }] };
  }

  /** One write after another, so that two changes don't undo each other. */
  let last: Promise<unknown> = Promise.resolve();
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const run = last.then(work);
    last = run.catch(() => {});
    return run;
  }
  /** Reads and writes again when somebody else wrote in between. */
  function atomically<T>(work: () => Promise<{ changes: CardioChange[]; result: T }>): Promise<T> {
    return inTurn(async () => {
      for (let i = 0; i < TRIES; i++) {
        const { changes, result } = await work();
        if (changes.length === 0 || (await store.write(changes))) return result;
      }
      throw new Error("Could not save the cardio workout");
    });
  }

  const readYou = async () => {
    const { value, change } = await store.read<Partial<You>>(YOU.kind, YOU.id);
    return { you: youOf(value), change };
  };
  /** As `atomically`, one after another with the other writes of the body. */
  const onBody = <T>(work: Parameters<typeof atomically<T>>[0]) =>
    store.inBody(() => atomically(work));
  const youChange = (value: You, ifChange: number): CardioChange => ({ ...YOU, value, ifChange });
  const changeYou = (f: (you: You) => You) =>
    atomically(async () => {
      const { you, change } = await readYou();
      return { changes: [youChange(f(you), change)], result: you };
    });

  /** Where the clock was at the last look, for a phone clock that is set back while it runs. */
  let seen: { uid: string; since: number; time: number; at: number } | null = null;
  async function readRunning() {
    const { value: r, change } = await store.read<Running>(RUN.kind, RUN.id);
    if (!r || r.since === null) return { value: r, change, isBack: false };
    const time = now();
    const last = seen?.uid === r.uid && seen.since === r.since ? seen : null;
    if (time < r.since || (last && time < last.time)) {
      // The workout goes on from there, or it would stand still or lose time
      return { value: { ...r, at: last?.at ?? r.at, since: time }, change, isBack: true };
    }
    seen = { uid: r.uid, since: r.since, time, at: clock.position(r, time) };
    return { value: r, change, isBack: false };
  }
  const changeRunning = (f: (r: Running) => Running) =>
    atomically(async () => {
      const { value, change } = await readRunning();
      const changes: CardioChange[] = value ? [{ ...RUN, value: f(value), ifChange: change }] : [];
      return { changes, result: undefined };
    });

  /** Puts the rows of a pain back, and the running workout as it was, at the time of now. */
  async function takingBack(written: CardioChange[]): Promise<Undo> {
    const rows = await Promise.all(
      written.map(async ({ kind, id }) => ({ kind, id, before: await store.read(kind, id) })),
    );
    return {
      undo: () =>
        onBody(async () => {
          const changes: CardioChange[] = [];
          for (const { kind, id, before } of rows) {
            const row = await store.read(kind, id);
            if (kind === RUN.kind) {
              const r = row.value as Running | null;
              const old = before.value as Running | null;
              if (!r || !old || r.uid !== old.uid) continue;
              const since = r.since === null ? null : now();
              const value = { ...old, at: clock.position(r, now()), since, atFinish: r.atFinish };
              changes.push({ kind, id, value, ifChange: row.change });
            } else if (row.change === before.change + 1) {
              // Not what something else has written since
              changes.push({ kind, id, value: before.value, ifChange: row.change });
            }
          }
          return { changes, result: undefined };
        }),
    };
  }

  const list = async () =>
    (await store.list<Record_>("cardio"))
      // One of a watch gives no level, no length and no step of a plan
      .filter((e) => typeof e === "object" && !e.watch)
      .map(entryOf)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));

  /** A pain goes on the body as after a lift. Head and "other" have no muscle to mark. */
  async function marking(where: string | null | string[], before?: Marked) {
    const areas = [where ?? []].flat().filter(isArea);
    const muscles = [...new Set(areas.flatMap(musclesOf))];
    if (!muscles.length) {
      return { changes: [] as CardioChange[], marked: before };
    }
    const at = momentOf(new Date(now()));
    // Without the pains that ended by themselves, so that one of them gets a new mark
    const open = await deps.marks?.(at.day).catch(() => undefined);
    // A mark that can't be read must not stop a new one
    const marks =
      open ?? (await store.list<Mark>("mark")).filter((m) => typeof m.from?.day === "string");
    const made = withMark(marks, muscles, "hurt", at, newId);
    const changes: CardioChange[] = markChanges(made).map(({ id, value, ifChange }) => ({
      kind: "mark" as const,
      id,
      value,
      ifChange,
    }));
    // A pain that is said again lasts from today, as after a lift
    for (const muscle of muscles) {
      const older = marks.some(
        (m) => m.muscle === muscle && m.kind === "hurt" && m.to === null && m.from.day < at.day,
      );
      if (older && !made.opened.some((m) => m.muscle === muscle)) {
        changes.push({ kind: "setting", id: saidHurts(muscle).id, value: at.day });
      }
    }
    // So a delete of an earlier workout keeps its mark, also when this one isn't saved
    changes.push({ kind: "cardio-you", id: "pain", value: { at: now() } });
    const marked: Marked = {
      at: [...(before?.at ?? []), at.at],
      opened: [...(before?.opened ?? []), ...made.opened.map((m) => m.id)],
      closed: [...(before?.closed ?? []), ...made.closed.map((m) => m.id)],
    };
    return { changes, marked };
  }

  /** The track of a machine: the plan that is followed, else free workouts. */
  function trackOf({ plan }: You, machine: Machine, log: Record_[] = []): Track {
    if (plan && programById(plan.id).machine === machine) {
      const { id, week: start, after } = plan;
      const isBefore = (e: Record_) => !!after && (e.finishedAt ?? e.startedAt) <= after;
      return { id, start, skip: log.filter(isBefore).length };
    }
    /* a run without a plan of your own is the walk and run plan */
    return machine === "run" ? { id: "run", machine } : { machine, asked: true };
  }

  /** The core reads a log as it grew, so two workouts of one day need their order. */
  const history = async () => (await list()).reverse();

  async function around(today: string) {
    const [{ you: stored }, log, facts, marks] = await Promise.all([
      readYou(),
      history(),
      deps.facts?.(today),
      store.list<Mark>("mark"),
    ]);
    const day = dayNumber(today);
    // A plan of a newer version is left in the store and not followed
    const you = { ...stored, plan: stored.plan && PROGRAMS[stored.plan.id] ? stored.plan : null };
    const { warning, doctor } = you;
    const warned = !!warning && !(doctor && doctor.at > warning.at);
    const open = (facts?.marks ?? marks).filter((m) => m.to === null);
    const marked: string[] = areasOf({ injuries: [], marks: open } as unknown as Body);
    const pains = [
      ...log.flatMap((e) => (e.hurt ? [{ area: e.hurt as string, day: e.day }] : [])),
      ...you.lost,
    ].filter((p) => p.area !== "chest-pain" && p.area !== "heart");
    const unmarked = pains.filter(
      (p) =>
        (!isArea(p.area) || musclesOf(p.area).length === 0) &&
        day - p.day < UNMARKED_DAYS &&
        p.day > (doctor?.day ?? -Infinity),
    );
    const hurt = [...new Set([...(facts?.hurt ?? []), ...marked, ...unmarked.map((p) => p.area)])];
    /* a pain that is no longer marked anywhere is gone */
    const gone = [...new Set(pains.map((p) => p.area))].filter((a) => !hurt.includes(a));
    const tired = log.some((e) => {
      const need = notRested(e, log, deps.exercises);
      return LEGS.some((m) => (need[m] ?? 0) - (day - e.day) > 0);
    });
    const rules = forRules(log);
    const place: DayFacts = {
      ...facts,
      notRested: !!facts?.notRested || tired,
      hardPrev: !!facts?.hardPrev || log.some((e) => day - e.day === 1 && isHard(e)),
    };
    const opening: Opening = {
      log: rules,
      today: day,
      me: you.me,
      opened: you.opened,
      plan: you.plan,
    };
    const a = { you, log: rules, all: log, day, today, warned, hurt, gone, place, opening };
    // What comes after a finished plan is open, as the plan itself was
    const then = you.plan && upcoming(a, programById(you.plan.id).machine).now;
    if (then) opening.opened = [...opening.opened, then];
    return a;
  }
  type Around = Awaited<ReturnType<typeof around>>;
  type Known = Pick<Around, "you" | "log" | "day" | "warned" | "hurt" | "gone" | "place">;

  function upcoming(
    a: Known,
    machine: Machine,
    log = a.log,
    day = a.day,
    track = trackOf(a.you, machine, a.log),
  ): NextResult {
    return next(track, log, day, {
      hurt: a.hurt,
      gone: a.gone,
      healed: a.place.healed,
      warning: a.warned,
      doctor: a.you.doctor?.day,
      E: a.you.me.E ?? undefined,
    });
  }

  /** The suggested easy length. Rows 1 to 5 of free workouts are what limits a machine. */
  const isHeld = (a: Around, m: Machine) => {
    const { row } = upcoming(a, m, a.log, a.day, { machine: m, asked: true });
    return row === 4 ? "break" : row <= 5 ? "pain" : null;
  };
  const lengthOf = (a: Around, m: Machine) => length(m, a.log, a.you.len, a.day, isHeld(a, m));
  /** A plan and a length that somebody tapped need no reason. */
  const lengthWhy = (a: Around, m: Machine) =>
    trackOf(a.you, m).id || a.you.len[m] ? "" : nextLength(m, a.log, a.day, isHeld(a, m)).why;

  /** A plan gives its next workout, without one it is the easy workout of the length. */
  function pick(a: Around, machine: Machine, n: NextResult): string {
    const planned = !!trackOf(a.you, machine).id;
    return (
      (planned ? n.id : easyId(machine, a.log, lengthOf(a, machine))) ?? n.id ?? "tread-walk-10m"
    );
  }

  /** A step up or down that the rules give the suggested workout. */
  const notchOf = (n: NextResult | null, kind: string, isSuggested: boolean) =>
    (kind === "go" && isSuggested && n?.notch) || 0;

  /** Why the suggested workout is another one than last time, or "". */
  function reason(a: Around, machine: Machine, n: NextResult, c: ReturnType<typeof judged>) {
    if (c.kind !== "go") return "";
    if (notchOf(n, c.kind, true) < 0 && n.row === 8 && n.kind !== "back") {
      const plain = runningOf(c, a.you.me, "");
      const isLighter = clock.moves(plain, clock.notched(plain, -1, now())).down.length > 0;
      // Its length can get shorter as well, and says so
      return lengthWhy(a, machine) || (isLighter ? WHY.sameLengthLighter : "");
    }
    if (!trackOf(a.you, machine).id) return lengthWhy(a, machine);
    const newest = a.log.findLast((e) => e.kind !== "timer" && e.machine === machine);
    if (n.kind === "back" && n.row === 4) {
      const before = newest && upcoming(a, machine, a.log, newest.day);
      return (before?.week ?? 1) > (n.week ?? 1) ? n.why : "";
    }
    if (n.kind === "back" && (n.row === 8 || n.row === 9)) return n.why;
    if (n.why === WHY.oneADay && newest?.kind !== "timer" && newest?.id === n.id) return n.why;
    if (n.row === 7 && newest?.kind !== "timer" && newest?.id === n.id) return WHY.stoppedRepeat;
    return "";
  }

  /** The workout as it starts, without a name or a step of its own. */
  const runningOf = (
    c: { id: string; ses: Session; eased?: boolean },
    me: You["me"],
    uid: string,
  ) =>
    ({
      ...{ uid, asked: c.id, startedAt: new Date(now()).toISOString() },
      ...{ session: c.ses, steps: c.ses.steps, me, at: 0, since: now(), skipped: [] },
      ...{ planned: clock.total(c.ses.steps), notch: 0, eased: !!c.eased || !!c.ses.eased },
      ...{ hurt: null, over: false },
    }) satisfies Running;

  /** The timer is in no list of workouts, so it comes as it is. */
  function judged(a: Around, what: string | Session, n: NextResult | null) {
    const id = typeof what === "string" ? what : what.id;
    /* a distance plan has its own limits of the day, which come before all the others */
    const listed = typeof what === "string" ? sessionById(what) : what;
    const { session, me, closed, why } = fit(listed, {
      ...{ log: a.all, today: a.day, me: a.you.me, healed: a.place.healed },
    });
    if (closed) return { ...shutFor(id, session, closed), me };
    const injured = a.place.injured ?? [];
    // "Do as planned" never opens a machine that an injury closes
    const shut = injured.some((x) => swap(column(session), [x]).ok === "no");
    const judged = judgeSession(
      session,
      {
        warned: a.warned,
        open: a.hurt,
        injured,
        day: a.place,
        me,
        own: !shut && a.you.asDone[id] === a.today,
      },
      n,
    );
    const line = judged.line || (why ?? "");
    const shown = { ...judged, line, ses: flatNames(judged.ses), me };
    /* a run that was cut says the kilometres that are left */
    if (clock.total(shown.ses.steps) !== clock.total(session.steps))
      shown.ses = { ...shown.ses, name: nameNow(shown.ses, me) };
    return shut ? { ...shown, can: false } : shown;
  }

  /**
   * A picked workout that was only made easier on its machine keeps its name. Another one, also on
   * the same machine, has its own.
   */
  function ownName(c: { kind: string; ses: Session; eased?: boolean }, id: string) {
    const own = c.kind !== "swap" && c.eased ? sessionById(id) : undefined;
    return own?.machine === c.ses.machine ? own.name : undefined;
  }

  /** The machine to offer: the plan's, else the one used last. */
  const usual = (you: You, log: Record_[]): Machine | undefined =>
    you.plan
      ? programById(you.plan.id).machine
      : [...log]
          .reverse()
          .find((e): e is SavedCardio => e.kind !== "timer" && MACHINES.includes(e.machine))
          ?.machine;

  /** Changes one record, and gives how to take it back. */
  async function edit(uid: string, f: (e: Record_) => Record_): Promise<Undo> {
    /** Writes the record, and the level it moved when this is the newest workout there. */
    const put = (make: (old: Record_) => Record_) =>
      atomically(async () => {
        const row = await store.read<Record_>("cardio", uid);
        if (!row.value) return { changes: [], result: null };
        const old = entryOf(row.value);
        const value = make(old);
        const changes: CardioChange[] = [];
        if (value.kind !== "timer" && value.steady && value.feel !== old.feel) {
          const log = forLevels(await list());
          const newest = log.find((e) => e.kind !== "timer" && e.machine === value.machine);
          const { you, change } = await readYou();
          const { key, from } = value.steady;
          if (newest?.uid === uid && (you.me[key] ?? null) === (old as SavedCardio).steady?.to) {
            const history = log.map((e) => (e.uid === uid ? value : e)).reverse();
            const level = nextSteady(value.machine, from, history, you.me) as number | null;
            value.steady = { key, from, to: level };
            changes.push(
              youChange({ ...you, me: { ...you.me, [key]: level ?? undefined } }, change),
            );
          }
        }
        changes.push({ kind: "cardio", id: uid, value, ifChange: row.change });
        return { changes, result: old };
      });
    const old = await put(f);
    return { undo: async () => void (old && (await put(() => ({ ...old })))) };
  }

  const followPlan = async (plan: You["plan"]): Promise<Undo> => {
    const before = await changeYou((you) => ({
      ...you,
      plan,
      opened: plan ? [...new Set([...you.opened, plan.id])] : you.opened,
    }));
    // Also what was opened: a plan taken by accident was never chosen, and none was stopped
    const { plan: old, opened } = before;
    return { undo: async () => void (await changeYou((you) => ({ ...you, plan: old, opened }))) };
  };

  /** Whether a pain, a warning or an injury closes the machine, or makes it easy. */
  function closedBy(a: Around, machine: Machine) {
    const c = judged(a, free.freeSession(machine), upcoming(a, machine));
    return c.kind === "closed" || c.kind === "swap" ? { closed: c.line } : { eased: !!c.eased };
  }

  async function startEmpty(machine: Machine, today: string): Promise<Started> {
    const a = await around(today);
    const open = closedBy(a, machine);
    if ("closed" in open) return { state: "closed", line: open.closed! };
    const step = free.freeStep(machine, null);
    return begin((uid) => {
      const session = free.freeSession(machine);
      const steps = [open.eased ? free.lighter(step, a.you.me.easy ?? 3.6) : step];
      return {
        uid,
        free: true,
        startedAt: new Date(now()).toISOString(),
        session,
        steps,
        me: a.you.me,
        at: 0,
        since: now(),
        skipped: [],
        planned: 0,
        notch: 0,
        eased: open.eased,
        hurt: null,
        over: false,
      };
    });
  }

  /** Adds a part to the empty workout that runs, or puts one back before the parts `before`. */
  async function putPart(step: RunStep, uid?: string, before?: string[]): Promise<Added> {
    const open = closedBy(await around(momentOf(new Date(now())).day), step.machine!);
    if ("closed" in open) return { state: "closed", line: open.closed! };
    return atomically<Added>(async () => {
      const { value: r, change } = await readRunning();
      const isGone = !r?.free || r.over || (uid !== undefined && r.uid !== uid);
      if (isGone || r.steps.some((s) => s.id === step.id))
        return { changes: [], result: { state: "none" } };
      const easy = open.eased || r.eased;
      const added = easy ? free.lighter(step, r.me.easy ?? 3.6) : step;
      const value = free.withPart(r, added, now(), before);
      return { changes: [{ ...RUN, value, ifChange: change }], result: { state: "added" } };
    });
  }

  /** Writes the new workout, unless another one of any kind is going on. */
  async function begin(make: (uid: string) => Running): Promise<Started> {
    const other = await deps.other?.runningName();
    if (other) return { state: "running", name: other };
    return atomically<Started>(async () => {
      const row = await readRunning();
      if (row.value)
        return { changes: [], result: { state: "running", name: row.value.session.name } };
      const uid = newId();
      return {
        changes: [{ ...RUN, value: make(uid), ifChange: row.change }],
        result: { state: "started", uid },
      };
    });
  }

  return {
    you: async () => (await readYou()).you,
    setSettings: async (given) =>
      void (await changeYou((y) => ({ ...y, settings: { ...y.settings, ...given } }))),
    doctorSaidYes: async () => void (await changeYou((y) => ({ ...y, doctor: stamp(y.warning) }))),
    setLevels: async (levels) => {
      await changeYou((y) => ({ ...y, me: { ...y.me, ...levels } }));
      // The running workout shows its numbers the new way at once
      await changeRunning((r) => ({
        ...r,
        me: { ...r.me, ...levels },
        ...(r.baseMe ? { baseMe: { ...r.baseMe, ...levels } } : {}),
      }));
    },
    setLength: async (machine, min) => {
      await changeYou((y) => {
        const { [machine]: _, ...others } = y.len;
        return { ...y, len: min === null ? others : { ...others, [machine]: min } };
      });
    },
    doAsPlanned: async (id, today) => {
      await changeYou((y) => ({ ...y, asDone: { ...y.asDone, [id]: today } }));
      return {
        undo: async () =>
          void (await changeYou((y) => {
            const { [id]: _, ...asDone } = y.asDone;
            return { ...y, asDone };
          })),
      };
    },
    suggest: async (today, machine) => {
      const a = await around(today);
      const n = upcoming(a, machine);
      const { first, more } = suggest(machine, {
        log: a.log,
        chosen: lengthOf(a, machine),
        plan: a.you.plan,
        next: n,
      });
      const open = (id: string) => ["go", "easy"].includes(judged(a, id, n).kind);
      const ids = [first, ...more].filter((id): id is string => !!id && open(id));
      const plans = Object.values(PROGRAMS).filter((p) => p.machine === machine);
      const plan = [a.you.plan?.id, ...plans.map((p) => p.id)].find(
        (p) => p && PROGRAMS[p]?.machine === machine && planOpen(p, a.opening),
      );
      const own = trackOf(a.you, machine).id
        ? null
        : nextLength(machine, a.log, a.day, isHeld(a, machine)).len;
      return { first: ids[0] ?? null, more: ids.slice(1, 3), plan: plan ?? null, length: own };
    },
    locked: async (today, ids) => {
      const { opening } = await around(today);
      return ids.filter((id) => locked(id, opening));
    },
    follow: (id) => {
      const { machine } = programById(id);
      // One that was finished before starts again. One that was stopped halfway goes on
      return around(momentOf(new Date(now())).day).then((a) => {
        const plan = { id, week: 1 };
        const isDone = !!upcoming(a, machine, a.log, a.day, { id, start: 1 }).over;
        return followPlan(isDone ? { ...plan, after: new Date(now()).toISOString() } : plan);
      });
    },
    stopPlan: () => followPlan(null),
    doors: async (today) => {
      const a = await around(today);
      const pace = a.you.me.easyrun ?? 7;
      const facts = { log: a.all, today: a.day, pace, injuries: a.place.injuries };
      return Object.fromEntries(
        Object.keys(PROGRAMS).flatMap((id) => {
          const found = door(id, facts);
          return found ? [[id, { ...found, lead: found.ok ? null : wayTo(id, facts) }]] : [];
        }),
      );
    },
    plan: async (today) => {
      const a = await around(today);
      if (!a.you.plan) return null;
      const program = programById(a.you.plan.id);
      const result = upcoming(a, program.machine);
      const week = result.over ? program.weeks.length : (result.week ?? a.you.plan.week);
      /* ticked: done well in a workout of this week */
      const ids = program.weeks[week - 1]?.s ?? [];
      const left = [...ids];
      const done: string[] = [];
      const { start, skip } = trackOf(a.you, program.machine, a.log);
      const { counted } = replay(program, start ?? 1, a.log, skip);
      a.log.forEach((e, k) => {
        if (e.kind === "timer" || !left.includes(e.id) || !counted.includes(e)) return;
        if (upcoming(a, program.machine, a.log.slice(0, k), e.day).week !== week) return;
        done.push(e.id);
        left.splice(left.indexOf(e.id), 1);
      });
      const workouts = ids.map((id) => {
        const at = done.indexOf(id);
        if (at >= 0) done.splice(at, 1);
        return { id, done: at >= 0 };
      });
      const { id, name } = program;
      return {
        id,
        name,
        week,
        weeks: program.weeks.length,
        workouts,
        next: result.id ?? null,
        over: !!result.over,
        then: result.now ?? null,
      };
    },

    today: async (today, machine, picked) => {
      const a = await around(today);
      if (a.warned) return { state: "closed", line: CHECK.warning };
      // A machine that is asked for has its workout also after one today
      // An empty workout leaves the workout of the plan for later today
      const counts = (e: Record_) => (e.kind === "timer" ? e.done > 0 : !e.free || !a.you.plan);
      if (!machine && a.log.some((e) => e.date === today && counts(e))) return { state: "done" };
      const m = machine ?? usual(a.you, a.log);
      if (!m) return { state: "never" };
      // A run without a plan is one of the first plan. Who stopped a plan doesn't get it back on Train
      const hasStopped = a.you.opened.some((id) => PROGRAMS[id]?.machine === "run");
      if (!machine && m === "run" && !a.you.plan && hasStopped) return { state: "never" };
      const n = upcoming(a, m);
      const c = judged(a, picked ?? pick(a, m, n), n);
      if (c.kind === "closed") return { state: "closed", line: c.line };
      const { id: asked, min, line, eased, can, injury } = c;
      // The name that it will run with
      const name = picked && ownName(c, picked);
      const session = name ? { ...c.ses, name } : c.ses;
      const why = picked ? "" : reason(a, m, n, c);
      return { state: "offer", asked, session, min, line, why, eased, can, injury };
    },

    start: async (what, today) => {
      if ("empty" in what) return startEmpty(what.empty, today);
      const a = await around(today);
      let c: {
        id: string;
        kind: string;
        line: string;
        ses: Session;
        eased?: boolean;
        me: You["me"];
      };
      let step = 0;
      if ("timer" in what) c = judged(a, timer(what.timer.pattern, what.timer.options), null);
      else {
        let machine: Machine | null;
        let id: string;
        let n: NextResult | null = null;
        if ("id" in what) {
          const { machine: m } = sessionById(what.id);
          machine = m === "timer" ? null : m;
          id = what.id;
          n = machine && upcoming(a, machine);
          if (!planIds(a.you.plan?.id ?? "").includes(id) && locked(id, a.opening))
            return { state: "locked" };
        } else {
          machine = what.machine;
          n = upcoming(a, machine);
          id = pick(a, machine, n);
        }
        c = judged(a, id, n);
        step = notchOf(n, c.kind, n?.id === id || (!!machine && !!n && pick(a, machine, n) === id));
      }
      if (c.kind === "closed") return { state: "closed", line: c.line };
      return begin((uid) => {
        // On another machine the workout is another one, and its own name says which
        const kept = "id" in what ? ownName(c, what.id) : undefined;
        const named = c.kind === "swap" ? undefined : (what.name ?? kept);
        const plain: Running = {
          ...runningOf(c, c.me, uid),
          ...(named && { session: { ...c.ses, name: named }, named: true }),
        };
        if (!step) return plain;
        const moved = clock.notched(plain, step < 0 ? -1 : 1, now());
        const name = nameNow({ ...moved.session, steps: moved.steps }, moved.me);
        return { ...moved, session: { ...moved.session, name } };
      });
    },
    running: async () => {
      let { value, isBack } = await readRunning();
      if (isBack) {
        await changeRunning((r) => r);
        ({ value } = await readRunning());
      }
      return value ? clock.view(value, now()) : null;
    },
    pause: () => changeRunning((r) => clock.paused(r, now())),
    goOn: () =>
      changeRunning((r) => {
        const on = clock.goingOn(r, now());
        if (on === r || !r.atFinish) return on;
        // A time that was corrected at Finish is wrong once the clock goes on
        const { minutes: _, ...atFinish } = r.atFinish;
        return { ...on, atFinish };
      }),
    skip: () => changeRunning((r) => (r.over ? r : clock.skipped(r, now()))),
    addPart: (machine, minutes) => putPart(free.freeStep(machine, minutes, newId())),
    removePart: (id) =>
      atomically(async () => {
        const { value: r, change } = await readRunning();
        const taken = r?.free && !r.over ? free.withoutPart(r, id, now()) : null;
        if (!taken) return { changes: [], result: null };
        const undo = () => putPart(taken.step, r!.uid, taken.after);
        return { changes: [{ ...RUN, value: taken.r, ifChange: change }], result: { undo } };
      }),
    nextPart: () => changeRunning((r) => (r.free ? free.nextPart(r, now()) : r)),
    setNumber: (key, value, part) =>
      changeRunning((r) => (r.free && !r.over ? free.withNumber(r, key, value, now(), part) : r)),
    change: (by) => changeRunning((r) => (r.over ? r : clock.notched(r, by, now()))),
    hurt: (where, how, keep) =>
      again(() =>
        onBody<"eased" | "stop">(async () => {
          const done = async (changes: CardioChange[], result: "eased" | "stop") => {
            // Read before the write, which comes next
            if (keep) keep(await takingBack(changes));
            return { changes, result };
          };
          const [{ value: r, change }, mine] = await Promise.all([readRunning(), readYou()]);
          const next = told(mine.you, where);
          // A pain is never lost, also when the workout is gone
          const { changes, marked } = await marking(where, r?.marked);
          if (next !== mine.you) changes.push(youChange(next, mine.change));
          if (!r) return done(changes, "stop");
          // A stopped workout stays as it was stopped
          if (r.over) {
            changes.push({ ...RUN, value: { ...r, marked }, ifChange: change });
            return done(changes, "stop");
          }
          const easy = how === "little" ? clock.eased(r, where, now()) : null;
          const value = easy ?? {
            ...clock.paused(free.onlyOpen(r, where, now()), now()),
            hurt: where,
            over: how === "worse",
          };
          changes.push({ ...RUN, value: { ...value, marked }, ifChange: change });
          return done(changes, easy ? "eased" : "stop");
        }),
      ),
    chestPain: () =>
      again(() =>
        atomically(async () => {
          const [{ you, change }, row] = await Promise.all([readYou(), readRunning()]);
          const changes = [youChange(told(you, "chest-pain"), change)];
          if (row.value) {
            const value = { ...clock.paused(row.value, now()), hurt: "chest-pain", over: true };
            changes.push({ ...RUN, value, ifChange: row.change });
          }
          return { changes, result: undefined };
        }),
      ),
    say: (said) => changeRunning((r) => ({ ...r, atFinish: said })),
    finish: (uid, said = {}) =>
      again(() =>
        onBody<Finished>(async () => {
          const [running, saved] = await Promise.all([
            readRunning(),
            store.read<Record_>("cardio", uid),
          ]);
          // The second tap of Save
          if (saved.value)
            return { changes: [], result: { state: "saved", entry: entryOf(saved.value) } };
          const r = running.value;
          if (!r || r.uid !== uid) return { changes: [], result: { state: "none" } };
          const what = clock.measured(r, now(), said.km, said.minutes);
          const { done } = what;
          const mine = await readYou();
          let you = told(mine.you, said.hurt);
          if (done < 60) {
            const { changes } = await marking(said.hurt ?? null);
            if (you !== mine.you) changes.push(youChange(you, mine.change));
            return { changes, result: { state: "short" } };
          }
          you = usedUp(you, r.asked);
          // Gone for good, so that deleting this workout doesn't bring the tapped length back
          const tapped = r.free ? "timer" : r.session.machine;
          if (tapped !== "timer" && you.len[tapped] !== undefined) {
            const { [tapped]: _, ...len } = you.len;
            you = { ...you, len };
          }
          const date = momentOf(new Date(r.startedAt)).day;
          // Chest pain is never written over by what hurt
          // Something else without a place doesn't write over the place that was said in the pause
          const later = said.hurt === "other" ? (r.hurt ?? said.hurt) : (said.hurt ?? r.hurt);
          const hurt = r.hurt === "chest-pain" ? r.hurt : later;
          // Before `finishedAt`, so that the pain that is said here doesn't count as a later one
          const pain = await marking(said.hurt ?? null, r.marked);
          const ended = endedEarlier(r, now());
          const common = {
            uid,
            date,
            day: dayNumber(date),
            startedAt: r.startedAt,
            name: r.session.name,
            feel: said.feel ?? null,
            hurt,
            better: null,
            eased: r.eased,
            finishedAt: new Date(now()).toISOString(),
            marked: pain.marked,
            ...ended,
          };
          // Done before it was written down, so it began earlier and doesn't end later than now
          const began = Date.parse(ended.endedAt ?? common.finishedAt) - done * 1000;
          if (said.minutes && began < Date.parse(r.startedAt))
            common.startedAt = new Date(began).toISOString();
          const changes: CardioChange[] = [{ ...RUN, value: null, ifChange: running.change }];
          let entry: Record_;
          if (what.kind === "timer") entry = { ...common, ...what };
          else {
            const value: SavedCardio = { ...common, ...what };
            const { machine } = what;
            const key = r.free
              ? null
              : machine === "bike"
                ? "bikeS"
                : machine === "climb"
                  ? "stairS"
                  : null;
            const from = (key && you.me[key]) || null;
            const to =
              key &&
              (nextSteady(machine, from, [...forLevels(await history()), value], you.me) as
                number | null);
            if (key && (from !== null || to)) {
              // Also when it stays, because a changed feel may move it later
              value.steady = { key, from, to: to || null };
              if (to !== from) you = { ...you, me: { ...you.me, [key]: to ?? undefined } };
            }
            entry = value;
          }
          if (you !== mine.you) changes.push(youChange(you, mine.change));
          changes.push(...pain.changes);
          changes.push({ kind: "cardio", id: uid, value: entry, ifChange: saved.change });
          return { changes, result: { state: "saved", entry } };
        }),
      ),
    // In the body's turn, so that a Save tapped just before comes first
    discard: () =>
      onBody(async () => {
        const row = await readRunning();
        const r = row.value;
        if (!r) return { changes: [], result: undefined };
        const changes: CardioChange[] = [{ ...RUN, value: null, ifChange: row.change }];
        // What was said on Finish to hurt is never lost with the workout
        const places = saidPlaces(r.atFinish);
        changes.push(...(await marking(places)).changes);
        const mine = await readYou();
        const you = places.reduce(told, usedUp(mine.you, r.asked));
        if (you !== mine.you) changes.push(youChange(you, mine.change));
        return { changes, result: undefined };
      }),

    list,
    get: async (uid) => {
      const { value } = await store.read<Record_>("cardio", uid);
      return value ? entryOf(value) : null;
    },
    setMinutes: (uid, minutes) =>
      edit(uid, (e) => {
        const done = Math.round(minutes * 60);
        if (!(done >= 60)) throw new Error("A workout has at least one minute");
        const end = Date.parse(endOf(e)) + (done - e.done) * 1000;
        const endedAt = new Date(
          Math.max(end, Date.parse(e.startedAt) + done * 1000),
        ).toISOString();
        return e.kind === "timer"
          ? { ...e, sec: Math.round((e.sec * done) / e.done), done, endedAt }
          : { ...e, steps: stepsUpTo(e.all, done), done, endedAt };
      }),
    setDistance: async (uid, km, sure) => {
      const { value } = await store.read<Record_>("cardio", uid);
      if (value && value.kind !== "timer" && value.machine === "row" && km && !sure) {
        const split = value.done / (km * 2);
        if (split < 80 || split > 240) return "ask";
      }
      return edit(uid, (e) => {
        if (e.kind === "timer" || !["tread", "run", "row"].includes(e.machine))
          throw new Error("This workout has no distance");
        const { km: _, ...rest } = e;
        return km ? { ...rest, km } : rest;
      });
    },
    setFeel: (uid, feel: Feel | null) => edit(uid, (e) => ({ ...e, feel })),
    remove: async (uid) => {
      const taken = await onBody(async () => {
        const row = await store.read<Record_>("cardio", uid);
        if (!row.value) return { changes: [], result: null };
        const entry = entryOf(row.value);
        const changes: CardioChange[] = [
          { kind: "cardio", id: uid, value: null, ifChange: row.change },
        ];
        let restored = false;
        if (entry.kind !== "timer" && entry.steady) {
          const { key, from, to } = entry.steady;
          const { you, change } = await readYou();
          // Not when a later workout or the person has moved it since
          const later = forLevels(await list()).some(
            (e) =>
              e.kind !== "timer" && e.machine === entry.machine && e.startedAt > entry.startedAt,
          );
          if (!later && (you.me[key] ?? null) === to) {
            restored = true;
            changes.push(
              youChange({ ...you, me: { ...you.me, [key]: from ?? undefined } }, change),
            );
          }
        }
        const marks = (await deps.marksBack?.(entry)) ?? [];
        changes.push(...marks.map(({ before: _, ...change }) => change));
        return { changes, result: { entry, restored, marks } };
      });
      return {
        undo: async () => {
          if (!taken) return;
          const { entry, restored, marks } = taken;
          await onBody(async () => {
            const row = await store.read<Record_>("cardio", uid);
            if (row.value) return { changes: [], result: undefined };
            const changes: CardioChange[] = [
              { kind: "cardio", id: uid, value: entry, ifChange: row.change },
            ];
            if (restored && entry.kind !== "timer" && entry.steady) {
              const { key, from, to } = entry.steady;
              const { you, change } = await readYou();
              if ((you.me[key] ?? null) === from)
                changes.push(
                  youChange({ ...you, me: { ...you.me, [key]: to ?? undefined } }, change),
                );
            }
            for (const { kind, id, before, ifChange } of marks) {
              const now = await store.read(kind, id);
              if (now.change === ifChange + 1) {
                changes.push({ kind, id, value: before, ifChange: now.change });
              }
            }
            return { changes, result: undefined };
          });
        },
      };
    },
    calories: async (uid, kg) => {
      const { value } = await store.read<Record_>("cardio", uid);
      return value ? kcal(entryOf(value), kg) : 0;
    },
    muscleMinutes: async (from, to) => {
      const sum: MuscleMinutes = {};
      for (const e of await list()) {
        if (e.date < from || e.date > to) continue;
        for (const [m, v] of Object.entries(muscles(e, deps.exercises))) {
          const key = m as keyof MuscleMinutes;
          sum[key] = (sum[key] ?? 0) + v;
        }
      }
      return sum;
    },
  };
}
