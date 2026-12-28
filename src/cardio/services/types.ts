/** What the screens of cardio ask for, and what they get. */
import type {
  CardioEntry,
  CoachLevel,
  DayPlace,
  ExerciseLookup,
  Feel,
  HealthAnswers,
  Machine,
  Me,
  MuscleMinutes,
  Session,
  Step,
  TimerEntry,
  TimerOptions,
  TimerPattern,
} from "../core";

/** Given by the main app, so that one workout of any kind runs at a time. */
export interface OtherWorkout {
  /** The name of the lift or swim that is going on, or null. */
  runningName(): Promise<string | null>;
}

/** What the main app knows about the body and the week. All of it may be missing. */
export type DayFacts = DayPlace & {
  /** Areas that hurt or are injured. */
  hurt?: string[];
  /** Days (YYYY-MM-DD) with a lift, for "3 workouts a week". */
  liftDays?: string[];
};

export type CardioDeps = {
  other?: OtherWorkout;
  facts?: (day: string) => Promise<DayFacts>;
  exercises?: ExerciseLookup;
  now?: () => number;
  newId?: () => string;
};

export type CardioSettings = { coach: CoachLevel; pausePodcast: boolean };
type Stamp = { day: number; at: number };

/** Everything about the person that cardio keeps. One row. */
export type You = {
  settings: CardioSettings;
  health: HealthAnswers | null;
  /** The levels and speeds for each machine. */
  me: Me;
  answers: Partial<Record<Machine, { key: string; day: number }>>;
  plan: { id: string; week: number } | null;
  /** The last chest pain. It is written the moment it is tapped. */
  warning: Stamp | null;
  doctor: Stamp | null;
  /** Pains of workouts that were thrown away. */
  lost: { area: string; day: number }[];
  /** The day somebody said a pain is gone, by area. */
  gone: Record<string, number>;
};

type Saved = {
  uid: string;
  name: string;
  /** YYYY-MM-DD of the start, also when it ended after midnight. */
  date: string;
  startedAt: string;
};
export type SavedCardio = CardioEntry &
  Saved & {
    hill: boolean;
    /** The whole workout, so that the minutes can be changed. */
    all: CardioEntry["steps"];
    /** The level before this workout moved it, and what it moved it to. */
    steady?: { key: "bikeS" | "stairS"; from: number; to: number };
  };
export type SavedTimer = TimerEntry & Saved;
export type Record_ = SavedCardio | SavedTimer;

/** A step of the running workout. `same`: the rest of a part that was changed in the middle. */
export type RunStep = Step & { same?: boolean };

export type Running = {
  uid: string;
  startedAt: string;
  session: Session;
  steps: RunStep[];
  me: Me;
  /** Seconds of the clock at `since`, below 0 while getting on. */
  at: number;
  /** When the clock last started, in ms. Null while paused. */
  since: number | null;
  /** Seconds left out of each step. */
  skipped: number[];
  planned: number;
  notch: number;
  eased: boolean;
  hurt: string | null;
  over: boolean;
};

export type RunView = {
  running: Running;
  /** Seconds, below 0 while getting on. */
  position: number;
  paused: boolean;
  over: boolean;
  step: RunStep;
  part: number;
  parts: number;
  left: number;
  done: number;
};

export type Offer =
  | { state: "closed"; line: string }
  | { state: "done" }
  | { state: "never" }
  | {
      state: "offer";
      session: Session;
      min: number;
      /** One sentence if today is different, or "". */
      line: string;
      eased: boolean;
    };

export type StartWhat =
  | { machine: Machine }
  | { id: string }
  | { timer: { pattern: TimerPattern; options?: TimerOptions } };

export type Started =
  | { state: "started"; uid: string }
  | { state: "running"; name: string }
  | { state: "closed"; line: string }
  /** The health questions come first. */
  | { state: "health" }
  /** The machine needs the answer to "How long can you go". */
  | { state: "ask"; machine: Machine };

export type Finished = { state: "saved"; entry: Record_ } | { state: "short" } | { state: "none" };

export type Undo = { undo(): Promise<void> };

export type PlanView = {
  id: string;
  name: string;
  week: number;
  weeks: number;
  workouts: { id: string; done: boolean }[];
  next: string | null;
};

export interface CardioServices {
  you(): Promise<You>;
  setSettings(next: Partial<CardioSettings>): Promise<void>;
  setHealth(answers: Omit<HealthAnswers, "day">): Promise<void>;
  doctorSaidYes(): Promise<void>;
  setLevels(levels: Partial<Me>): Promise<void>;
  answer(machine: Machine, key: string): Promise<void>;
  painGone(area: string): Promise<void>;
  follow(program: string): Promise<Undo>;
  stopPlan(): Promise<Undo>;
  plan(today: string): Promise<PlanView | null>;

  today(today: string, machine?: Machine): Promise<Offer>;
  start(what: StartWhat, today: string): Promise<Started>;
  running(): Promise<RunView | null>;
  startNow(): Promise<void>;
  pause(): Promise<void>;
  goOn(): Promise<void>;
  skip(): Promise<void>;
  /** -1 is easier, 1 is harder. */
  change(by: -1 | 1): Promise<void>;
  /** "stop": even an easy version isn't allowed, so only finishing is left. */
  hurt(area: string, how: "little" | "worse"): Promise<"eased" | "stop">;
  chestPain(): Promise<void>;
  finish(uid: string, said?: { feel?: Feel | null; hurt?: string | null }): Promise<Finished>;
  discard(): Promise<void>;

  /** Newest first. */
  list(): Promise<Record_[]>;
  get(uid: string): Promise<Record_ | null>;
  setMinutes(uid: string, minutes: number): Promise<Undo>;
  /** "ask": the split is unusual, call again with `sure`. */
  setDistance(uid: string, km: number | null, sure?: boolean): Promise<Undo | "ask">;
  setFeel(uid: string, feel: Feel | null): Promise<Undo>;
  remove(uid: string): Promise<Undo>;
  calories(uid: string, kg?: number): Promise<number>;
  /** Weighted minutes of the workouts from `from` to `to`, both included. */
  muscleMinutes(from: string, to: string): Promise<MuscleMinutes>;
}
