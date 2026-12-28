/** `CardioServices` over the store. */
import {
  health,
  muscles,
  next,
  nextSteady,
  programById,
  sessionById,
  start as startOf,
  timer,
  type Feel,
  type Machine,
  type MuscleMinutes,
  type Session,
  type Track,
} from "../core";
import { momentOf } from "../../core/body";
import { newUuid } from "../../newUuid";
import { check, WARNING, type Checked } from "./check";
import * as clock from "./clock";
import { dayNumber, entryOf, kcal, stepsUpTo, youOf } from "./record";
import type { CardioChange, CardioStore } from "./store";
import type {
  CardioDeps,
  CardioServices,
  Finished,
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

  /** The track of a machine: the plan that is followed, or what the answer leads to. */
  function trackOf(you: You, machine: Machine): { track: Track; first?: string } {
    if (you.plan && programById(you.plan.id).machine === machine)
      return { track: { id: you.plan.id, start: you.plan.week } };
    const given = you.answers[machine];
    if (!given) return { track: { machine } };
    const s = startOf(machine, given.key);
    const track: Track = s.program
      ? { id: s.program, start: s.week, answer: s.key }
      : { machine: s.machine, answer: s.key, t: s.t, then: s.then };
    return { track, first: s.session };
  }

  async function around(today: string) {
    const [{ you }, log, facts] = await Promise.all([readYou(), list(), deps.facts?.(today)]);
    const day = dayNumber(today);
    const { warning, doctor } = you;
    const warned = !!warning && !(doctor && doctor.at > warning.at);
    const answers = you.health;
    // 3 workouts a week over the three weeks before the health answers count as known
    const ref = answers?.day ?? day;
    const days = new Set(
      [...log.map((e) => e.day), ...(facts?.liftDays ?? []).map(dayNumber)].filter(
        (d) => d <= ref && d > ref - 21,
      ),
    );
    const known = days.size >= 9 || !!answers?.active;
    const state = answers
      ? health({ ...answers, active: answers.disease ? !!answers.active : known }, day)
      : undefined;
    const pains = [
      ...log.flatMap((e) =>
        e.hurt && e.hurt !== "chest-pain" && e.hurt !== "heart" && e.better !== "gone"
          ? [{ area: e.hurt, day: e.day }]
          : [],
      ),
      ...you.lost,
    ].filter((p) => p.day > (you.gone[p.area] ?? -Infinity));
    const areas = [...new Set([...(facts?.hurt ?? []), ...pains.map((p) => p.area)])];
    return { you, log, facts, day, warned, state, areas };
  }
  type Around = Awaited<ReturnType<typeof around>>;

  function judge(a: Around, asked: Session | null, machine: Machine | null) {
    let session = asked;
    let result = null;
    if (machine) {
      const { track, first } = trackOf(a.you, machine);
      result = next(track, a.log, a.day, {
        hurt: a.areas,
        health: a.state,
        warning: a.warned,
        doctor: a.you.doctor?.day,
        sore: a.facts?.sore,
        notRested: a.facts?.notRested,
        E: a.you.me.E ?? undefined,
      });
      // The first workout of an answer stays until it was done once
      const tried = a.log.some(
        (e) => e.kind !== "timer" && e.id === first && e.done >= 0.8 * e.planned,
      );
      const id = first && !tried && !result.cut && result.kind !== "closed" ? first : result.id;
      session ??= id ? sessionById(id) : null;
      if (id !== result.id) result = { ...result, min: undefined, id };
    }
    const checked: Checked = session
      ? check(session, {
          warning: a.warned,
          health: a.state,
          next: result,
          areas: a.areas,
          place: a.facts ?? {},
          me: a.you.me,
        })
      : { closed: true, line: result?.why ?? "" };
    return checked;
  }

  /** The machine to offer: the plan's, else the one used last. */
  const usual = (you: You, log: Record_[]): Machine | undefined =>
    you.plan
      ? programById(you.plan.id).machine
      : (log.find((e): e is SavedCardio => e.kind !== "timer")?.machine ??
        (Object.keys(you.answers)[0] as Machine | undefined));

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
          if (newest?.uid === uid && you.me[key] === (old as SavedCardio).steady?.to) {
            const history = log.map((e) => (e.uid === uid ? value : e));
            const level = nextSteady(value.machine, from, history) as number;
            value.steady = { key, from, to: level };
            changes.push(youChange({ ...you, me: { ...you.me, [key]: level } }, change));
          }
        }
        changes.push({ kind: "cardio", id: uid, value, ifChange: row.change });
        return { changes, result: old };
      });
    const old = await put(f);
    return { undo: async () => void (old && (await put(() => ({ ...old })))) };
  }

  const followPlan = async (plan: You["plan"]): Promise<Undo> => {
    const before = await changeYou((you) => ({ ...you, plan }));
    return { undo: async () => void (await changeYou((you) => ({ ...you, plan: before.plan }))) };
  };

  return {
    you: async () => (await readYou()).you,
    setSettings: async (given) =>
      void (await changeYou((y) => ({ ...y, settings: { ...y.settings, ...given } }))),
    setHealth: async (answers) =>
      void (await changeYou((y) => ({ ...y, health: { ...answers, day: stamp().day } }))),
    doctorSaidYes: async () =>
      void (await changeYou((y) => ({
        ...y,
        doctor: stamp(),
        health: y.health && !health(y.health).open ? { ...y.health, doctor: true } : y.health,
      }))),
    setLevels: async (levels) =>
      void (await changeYou((y) => ({ ...y, me: { ...y.me, ...levels } }))),
    answer: async (machine, key) =>
      void (await changeYou((y) => ({
        ...y,
        answers: { ...y.answers, [machine]: { key, day: stamp().day } },
      }))),
    painGone: async (hurt) =>
      void (await changeYou((y) => ({
        ...y,
        gone: { ...y.gone, [hurt]: stamp().day },
        lost: y.lost.filter((p) => p.area !== hurt),
      }))),
    follow: (id) => {
      programById(id);
      return followPlan({ id, week: 1 });
    },
    stopPlan: () => followPlan(null),
    plan: async (today) => {
      const a = await around(today);
      if (!a.you.plan) return null;
      const program = programById(a.you.plan.id);
      const result = next({ id: program.id, start: a.you.plan.week }, a.log, a.day, {
        health: a.state,
        hurt: a.areas,
        warning: a.warned,
        doctor: a.you.doctor?.day,
      });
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
      if (a.warned) return { state: "closed", line: WARNING };
      if (a.log.some((e) => e.date === today)) return { state: "done" };
      const m = machine ?? usual(a.you, a.log);
      if (!m) return { state: "never" };
      const c = judge(a, null, m);
      if (c.closed) return { state: "closed", line: c.line };
      const { session, line, eased } = c;
      return { state: "offer", session, min: session.min, line, eased };
    },

    start: async (what, today) => {
      const a = await around(today);
      if (!a.you.health) return { state: "health" };
      let session: Session | null = null;
      let machine: Machine | null = null;
      if ("timer" in what) session = timer(what.timer.pattern, what.timer.options);
      else if ("id" in what) {
        session = sessionById(what.id);
        if (session.machine !== "timer") machine = session.machine;
      } else {
        machine = what.machine;
        const planned = a.you.plan && programById(a.you.plan.id).machine === machine;
        if (!planned && !a.you.answers[machine] && !a.log.some((e) => usedOn(e, machine!)))
          return { state: "ask", machine };
      }
      const c = judge(a, session, machine);
      if (c.closed) return { state: "closed", line: c.line };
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
          session: c.session,
          steps: c.session.steps,
          me: a.you.me,
          at: -clock.GET_ON,
          since: now(),
          skipped: [],
          planned: clock.total(c.session.steps),
          notch: 0,
          eased: c.eased || !!c.session.eased,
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
    startNow: () =>
      changeRunning((r) => (clock.position(r, now()) < 0 ? { ...r, at: 0, since: now() } : r)),
    pause: () => changeRunning((r) => clock.paused(r, now())),
    goOn: () => changeRunning((r) => clock.goingOn(r, now())),
    skip: () => changeRunning((r) => (r.over ? r : clock.skipped(r, now()))),
    change: (by) => changeRunning((r) => (r.over ? r : clock.notched(r, by, now()))),
    hurt: (where, how) =>
      atomically<"eased" | "stop">(async () => {
        const { value: r, change } = await readRunning();
        if (!r) return { changes: [], result: "stop" };
        const easy = how === "little" ? clock.eased(r, where, now()) : null;
        const value = easy ?? {
          ...clock.paused(r, now()),
          hurt: where,
          over: how === "worse" || r.over,
        };
        return {
          changes: [{ ...RUN, value, ifChange: change }],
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
      atomically<Finished>(async () => {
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
        if (done < 60) return { changes: [], result: { state: "short" } };
        const date = momentOf(new Date(r.startedAt)).day;
        // Chest pain is never written over by what hurt
        const hurt = r.hurt === "chest-pain" ? r.hurt : (said.hurt ?? r.hurt);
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
        };
        const changes: CardioChange[] = [{ ...RUN, value: null, ifChange: running.change }];
        let entry: Record_;
        const { machine } = r.session;
        if (machine === "timer") {
          const each = clock.doneSteps(r, now());
          const sec = r.steps.reduce((a, s, i) => a + (s.kind === "work" ? each[i]! : 0), 0);
          const { ex, effort } = r.session;
          entry = { ...common, kind: "timer", ex, effort, sec, done };
        } else {
          const value: SavedCardio = {
            ...common,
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
          const from = key ? you.me[key] : undefined;
          if (key && from !== undefined) {
            const to = nextSteady(machine, from, [...(await list()), value]) as number;
            // Also when it stays, because a changed feel may move it later
            value.steady = { key, from, to };
            if (to !== from)
              changes.push(youChange({ ...you, me: { ...you.me, [key]: to } }, change));
          }
          entry = value;
        }
        changes.push({ kind: "cardio", id: uid, value: entry, ifChange: saved.change });
        return { changes, result: { state: "saved", entry } };
      }),
    discard: () =>
      atomically(async () => {
        const row = await readRunning();
        const r = row.value;
        if (!r) return { changes: [], result: undefined };
        const changes: CardioChange[] = [{ ...RUN, value: null, ifChange: row.change }];
        if (r.hurt && r.hurt !== "chest-pain") {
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
      const taken = await atomically(async () => {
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
          if (!later && you.me[key] === to) {
            restored = true;
            changes.push(youChange({ ...you, me: { ...you.me, [key]: from } }, change));
          }
        }
        return { changes, result: { entry, restored } };
      });
      return {
        undo: async () => {
          if (!taken) return;
          const { entry, restored } = taken;
          await atomically(async () => {
            const row = await store.read<Record_>("cardio", uid);
            if (row.value) return { changes: [], result: undefined };
            const changes: CardioChange[] = [
              { kind: "cardio", id: uid, value: entry, ifChange: row.change },
            ];
            if (restored && entry.kind !== "timer" && entry.steady) {
              const { key, from, to } = entry.steady;
              const { you, change } = await readYou();
              if (you.me[key] === from)
                changes.push(youChange({ ...you, me: { ...you.me, [key]: to } }, change));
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

const usedOn = (e: Record_, machine: Machine) => e.kind !== "timer" && e.machine === machine;
