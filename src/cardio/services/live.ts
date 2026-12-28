/** `CardioServices` over the store. */
import {
  CHECK,
  easyId,
  judgeSession,
  locked,
  muscles,
  notRested,
  planIds,
  planOpen,
  PROGRAMS,
  suggest,
  isHard,
  next,
  nextSteady,
  programById,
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
} from "../core";
import { isArea, momentOf, musclesOf, type Body, type Mark } from "../../core/body";
import { areasOf } from "../../core/bodyState";
import { markChanges, withMark } from "../../services/liveBody";
import { newUuid } from "../../newUuid";
import * as clock from "./clock";
import { dayNumber, entryOf, kcal, stepsUpTo, youOf } from "./record";
import type { CardioChange, CardioStore } from "./store";
import type {
  CardioDeps,
  CardioServices,
  DayFacts,
  Finished,
  Marked,
  Record_,
  Running,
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

export function liveCardio(store: CardioStore, deps: CardioDeps = {}): CardioServices {
  const now = deps.now ?? Date.now;
  const newId = deps.newId ?? newUuid;
  const stamp = () => ({ day: dayNumber(momentOf(new Date(now())).day), at: now() });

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

  const readRunning = () => store.read<Running>(RUN.kind, RUN.id);
  const changeRunning = (f: (r: Running) => Running) =>
    atomically(async () => {
      const { value, change } = await readRunning();
      const changes: CardioChange[] = value ? [{ ...RUN, value: f(value), ifChange: change }] : [];
      return { changes, result: undefined };
    });

  const list = async () =>
    (await store.list<Record_>("cardio"))
      .map(entryOf)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));

  /** A pain goes on the body as after a lift. Head and "other" have no muscle to mark. */
  async function marking(where: string | null, before?: Marked) {
    if (!where || !isArea(where) || !musclesOf(where).length) {
      return { changes: [] as CardioChange[], marked: before };
    }
    const marks = await store.list<Mark>("mark");
    const at = momentOf(new Date(now()));
    const made = withMark(marks, musclesOf(where), "hurt", at, newId);
    const changes: CardioChange[] = markChanges(made).map(({ id, value, ifChange }) => ({
      kind: "mark" as const,
      id,
      value,
      ifChange,
    }));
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
  function trackOf(you: You, machine: Machine): Track {
    if (you.plan && programById(you.plan.id).machine === machine)
      return { id: you.plan.id, start: you.plan.week };
    /* a run without a plan of your own is the walk and run plan */
    return machine === "run" ? { id: "run", machine } : { machine };
  }

  async function around(today: string) {
    const [{ you }, log, facts, marks] = await Promise.all([
      readYou(),
      list(),
      deps.facts?.(today),
      store.list<Mark>("mark"),
    ]);
    const day = dayNumber(today);
    const { warning, doctor } = you;
    const warned = !!warning && !(doctor && doctor.at > warning.at);
    const open = marks.filter((m) => m.to === null);
    const marked: string[] = areasOf({ injuries: [], marks: open } as unknown as Body);
    const pains = [
      ...log.flatMap((e) => (e.hurt ? [{ area: e.hurt as string, day: e.day }] : [])),
      ...you.lost,
    ].filter((p) => p.area !== "chest-pain" && p.area !== "heart");
    const unmarked = pains.filter(
      (p) =>
        (p.area === "head" || p.area === "other") &&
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
    const place: DayFacts = {
      ...facts,
      notRested: !!facts?.notRested || tired,
      hardPrev: !!facts?.hardPrev || log.some((e) => day - e.day === 1 && isHard(e)),
    };
    const opening: Opening = {
      log,
      today: day,
      me: you.me,
      opened: you.opened,
      plan: you.plan,
    };
    return { you, log, day, today, warned, hurt, gone, place, opening };
  }
  type Around = Awaited<ReturnType<typeof around>>;

  function upcoming(a: Around, machine: Machine): NextResult {
    return next(trackOf(a.you, machine), a.log, a.day, {
      hurt: a.hurt,
      gone: a.gone,
      warning: a.warned,
      doctor: a.you.doctor?.day,
      E: a.you.me.E ?? undefined,
    });
  }

  /** A plan gives its next workout, without one it is the easy workout of the length. */
  function pick(a: Around, machine: Machine, n: NextResult): string {
    const planned = !!trackOf(a.you, machine).id;
    return (planned ? n.id : easyId(machine, a.log, a.you.len)) ?? n.id ?? "tread-walk-10m";
  }

  /** The timer is in no list of workouts, so it comes as it is. */
  function judged(a: Around, what: string | Session, n: NextResult | null) {
    const id = typeof what === "string" ? what : what.id;
    const session = typeof what === "string" ? sessionById(what) : what;
    return judgeSession(
      session,
      {
        warned: a.warned,
        open: a.hurt,
        injured: a.place.injured ?? [],
        day: a.place,
        me: a.you.me,
        own: a.you.asDone[id] === a.today,
      },
      n,
    );
  }

  /** The machine to offer: the plan's, else the one used last. */
  const usual = (you: You, log: Record_[]): Machine | undefined =>
    you.plan
      ? programById(you.plan.id).machine
      : log.find((e): e is SavedCardio => e.kind !== "timer")?.machine;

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
          const log = await list();
          const newest = log.find((e) => e.kind !== "timer" && e.machine === value.machine);
          const { you, change } = await readYou();
          const { key, from } = value.steady;
          if (newest?.uid === uid && (you.me[key] ?? null) === (old as SavedCardio).steady?.to) {
            const history = log.map((e) => (e.uid === uid ? value : e));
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
    return { undo: async () => void (await changeYou((you) => ({ ...you, plan: before.plan }))) };
  };

  return {
    you: async () => (await readYou()).you,
    setSettings: async (given) =>
      void (await changeYou((y) => ({ ...y, settings: { ...y.settings, ...given } }))),
    doctorSaidYes: async () => void (await changeYou((y) => ({ ...y, doctor: stamp() }))),
    setLevels: async (levels) =>
      void (await changeYou((y) => ({ ...y, me: { ...y.me, ...levels } }))),
    setLength: async (machine, min) =>
      void (await changeYou((y) => ({ ...y, len: { ...y.len, [machine]: min } }))),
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
      const { first, more } = suggest(machine, { ...a.you, log: a.log, next: n });
      const open = (id: string) => judged(a, id, n).kind !== "closed";
      const ids = [first, ...more].filter((id): id is string => !!id && open(id));
      const plans = Object.values(PROGRAMS).filter((p) => p.machine === machine);
      const plan = [a.you.plan?.id, ...plans.map((p) => p.id)].find(
        (p) => p && PROGRAMS[p]?.machine === machine && planOpen(p, a.opening),
      );
      return { first: ids[0] ?? null, more: ids.slice(1, 3), plan: plan ?? null };
    },
    locked: async (today, ids) => {
      const { opening } = await around(today);
      return ids.filter((id) => locked(id, opening));
    },
    follow: (id) => {
      programById(id);
      return followPlan({ id, week: 1 });
    },
    stopPlan: () => followPlan(null),
    plan: async (today) => {
      const a = await around(today);
      if (!a.you.plan) return null;
      const program = programById(a.you.plan.id);
      const result = upcoming(a, program.machine);
      const week = result.over ? program.weeks.length : (result.week ?? a.you.plan.week);
      const done = a.log.flatMap((e) => (e.kind === "timer" ? [] : [e.id]));
      const workouts = (program.weeks[week - 1]?.s ?? []).map((id) => {
        const at = done.indexOf(id);
        if (at >= 0) done.splice(at, 1);
        return { id, done: at >= 0 };
      });
      const { id, name } = program;
      return { id, name, week, weeks: program.weeks.length, workouts, next: result.id ?? null };
    },

    today: async (today, machine) => {
      const a = await around(today);
      if (a.warned) return { state: "closed", line: CHECK.warning };
      if (a.log.some((e) => e.date === today)) return { state: "done" };
      const m = machine ?? usual(a.you, a.log);
      if (!m) return { state: "never" };
      const n = upcoming(a, m);
      const c = judged(a, pick(a, m, n), n);
      if (c.kind === "closed") return { state: "closed", line: c.line };
      const { ses, min, line, eased, can } = c;
      return { state: "offer", session: ses, min, line, eased, can };
    },

    start: async (what, today) => {
      const a = await around(today);
      let c: { kind: string; line: string; ses: Session; eased?: boolean };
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
      }
      if (c.kind === "closed") return { state: "closed", line: c.line };
      const other = await deps.other?.runningName();
      if (other) return { state: "running", name: other };
      return atomically<Started>(async () => {
        const row = await readRunning();
        if (row.value)
          return { changes: [], result: { state: "running", name: row.value.session.name } };
        const uid = newId();
        const value: Running = {
          uid,
          startedAt: new Date(now()).toISOString(),
          session: c.ses,
          steps: c.ses.steps,
          me: a.you.me,
          at: 0,
          since: now(),
          skipped: [],
          planned: clock.total(c.ses.steps),
          notch: 0,
          eased: !!c.eased || !!c.ses.eased,
          hurt: null,
          over: false,
        };
        return {
          changes: [{ ...RUN, value, ifChange: row.change }],
          result: { state: "started", uid },
        };
      });
    },
    running: async () => {
      const { value } = await readRunning();
      return value ? clock.view(value, now()) : null;
    },
    pause: () => changeRunning((r) => clock.paused(r, now())),
    goOn: () => changeRunning((r) => clock.goingOn(r, now())),
    skip: () => changeRunning((r) => (r.over ? r : clock.skipped(r, now()))),
    change: (by) => changeRunning((r) => (r.over ? r : clock.notched(r, by, now()))),
    hurt: (where, how) =>
      onBody<"eased" | "stop">(async () => {
        const { value: r, change } = await readRunning();
        // A pain is never lost, also when the workout is gone
        if (!r) return { changes: (await marking(where)).changes, result: "stop" };
        const easy = how === "little" ? clock.eased(r, where, now()) : null;
        const value = easy ?? {
          ...clock.paused(r, now()),
          hurt: where,
          over: how === "worse" || r.over,
        };
        const { changes, marked } = await marking(where, r.marked);
        return {
          changes: [{ ...RUN, value: { ...value, marked }, ifChange: change }, ...changes],
          result: easy ? "eased" : "stop",
        };
      }),
    chestPain: () =>
      atomically(async () => {
        const [{ you, change }, row] = await Promise.all([readYou(), readRunning()]);
        const changes = [youChange({ ...you, warning: stamp() }, change)];
        if (row.value) {
          const value = { ...clock.paused(row.value, now()), hurt: "chest-pain", over: true };
          changes.push({ ...RUN, value, ifChange: row.change });
        }
        return { changes, result: undefined };
      }),
    finish: (uid, said = {}) =>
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
        const { steps, all } = clock.record(r, now());
        const done = steps.reduce((a, s) => a + s.sec, 0);
        if (done < 60)
          return {
            changes: (await marking(said.hurt ?? null)).changes,
            result: { state: "short" },
          };
        const date = momentOf(new Date(r.startedAt)).day;
        // Chest pain is never written over by what hurt
        const hurt = r.hurt === "chest-pain" ? r.hurt : (said.hurt ?? r.hurt);
        // Before `finishedAt`, so that the pain that is said here doesn't count as a later one
        const pain = await marking(said.hurt ?? null, r.marked);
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
        };
        const changes: CardioChange[] = [{ ...RUN, value: null, ifChange: running.change }];
        let entry: Record_;
        const { machine } = r.session;
        if (machine === "timer") {
          const each = clock.doneSteps(r, now());
          const sec = r.steps.reduce((a, s, i) => a + (s.kind === "work" ? each[i]! : 0), 0);
          const { ex, effort } = r.session;
          entry = { ...common, kind: "timer", ex, effort, sec, done, marked: pain.marked };
        } else {
          const value: SavedCardio = {
            ...common,
            marked: pain.marked,
            id: r.session.id,
            machine,
            hill: !!r.session.hill,
            planned: r.planned,
            done,
            steps,
            all,
          };
          const { you, change } = await readYou();
          const key = machine === "bike" ? "bikeS" : machine === "climb" ? "stairS" : null;
          const from = (key && you.me[key]) || null;
          const to =
            key && (nextSteady(machine, from, [...(await list()), value], you.me) as number | null);
          if (key && (from !== null || to)) {
            // Also when it stays, because a changed feel may move it later
            value.steady = { key, from, to: to || null };
            if (to !== from)
              changes.push(
                youChange({ ...you, me: { ...you.me, [key]: to ?? undefined } }, change),
              );
          }
          entry = value;
        }
        changes.push(...pain.changes);
        changes.push({ kind: "cardio", id: uid, value: entry, ifChange: saved.change });
        return { changes, result: { state: "saved", entry } };
      }),
    discard: () =>
      atomically(async () => {
        const row = await readRunning();
        const r = row.value;
        if (!r) return { changes: [], result: undefined };
        const changes: CardioChange[] = [{ ...RUN, value: null, ifChange: row.change }];
        if (r.hurt === "head" || r.hurt === "other") {
          const { you, change } = await readYou();
          const lost = [...you.lost, { area: r.hurt, day: stamp().day }];
          changes.push(youChange({ ...you, lost }, change));
        }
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
        return e.kind === "timer"
          ? { ...e, sec: Math.round((e.sec * done) / e.done), done }
          : { ...e, steps: stepsUpTo(e.all, done), done };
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
          const later = (await list()).some(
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
