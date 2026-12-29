/** What the screens of cardio ask for, and what they get. */
import type { Mark } from "../../core/body";
import type { SaidAtFinish } from "../../services/workoutTypes";
import type {
  CardioEntry,
  CoachLevel,
  DayPlace,
  ExerciseLookup,
  Feel,
  Length,
  Lengths,
  Machine,
  Me,
  MuscleMinutes,
  Session,
  Step,
  TimerEntry,
  TimerOptions,
  TimerPattern,
  Today,
} from "../core";

/** Given by the main app, so that one workout of any kind runs at a time. */
export interface OtherWorkout {
  /** The name of the lift or swim that is going on, or null. */
  runningName(): Promise<string | null>;
}

/** What the main app knows about the body and the week. All of it may be missing. */
export type DayFacts = DayPlace & {
  /** Areas that are injured. */
  hurt?: string[];
  /** Which of them are injuries. */
  injured?: string[];
  healed?: Today["healed"];
  /** Every injury with the day it has healed, or null while it is open. */
  injuries?: { area: string; day: number | null }[];
  /** The marks that are open on this day. A pain can be over without a change in the store. */
  marks?: Mark[];
};

export type CardioDeps = {
  other?: OtherWorkout;
  /** The marks that still last on a day. */
  marks?: (day: string) => Promise<Mark[]>;
  facts?: (day: string) => Promise<DayFacts>;
  exercises?: ExerciseLookup;
  /** Gives the marks of a deleted workout back, where nothing else has said the same. */
  marksBack?: (entry: Record_) => Promise<MarkBack[]>;
  now?: () => number;
  newId?: () => string;
};

/** The marks that the pains of one workout opened and closed, and when they were told. */
export type Marked = { at: string[]; opened: string[]; closed: string[] };

export type MarkBack = {
  kind: "mark";
  id: string;
  value: unknown | null;
  ifChange: number;
  before: unknown;
};

export type CardioSettings = { coach: CoachLevel; pausePodcast: boolean };
type Stamp = { day: number; at: number };

/** Everything about the person that cardio keeps. One row. */
export type You = {
  settings: CardioSettings;
  /** The levels and speeds for each machine. */
  me: Me;
  /** The length chosen on the page of a machine. */
  len: Lengths;
  /** Plans that were used. Their workouts stay open. */
  opened: string[];
  /** "Do as planned", by workout: the day it was said. */
  asDone: Record<string, string>;
  /** `after`: when a finished plan was taken again. What was done before is of the last time. */
  plan: { id: string; week: number; after?: string } | null;
  /** The last chest pain. It is written the moment it is tapped. */
  warning: Stamp | null;
  doctor: Stamp | null;
  /** Pains without a muscle to mark (head, other), written the moment they are told. */
  lost: { area: string; day: number }[];
};

type Saved = {
  uid: string;
  name: string;
  /** YYYY-MM-DD of the start, also when it ended after midnight. */
  date: string;
  startedAt: string;
  finishedAt?: string;
  /** When the workout ended, where that isn't when it was saved. */
  endedAt?: string;
  marked?: Marked;
  /** Of a watch or the website, so never sent and not changed here. */
  watch?: true;
  /** It came without a start time. */
  untimed?: true;
};
export type SavedCardio = CardioEntry &
  Saved & {
    hill: boolean;
    /** An empty workout. It counts for the next length and as no break, see `forRules`. */
    free?: true;
    /** The whole workout, so that the minutes can be changed. */
    all: CardioEntry["steps"];
    /** The level before this workout moved it, and what it moved it to. */
    steady?: { key: "bikeS" | "stairS"; from: number | null; to: number | null };
  };
export type SavedTimer = TimerEntry & Saved & { km?: number };
export type Record_ = SavedCardio | SavedTimer;

/** A step of the running workout. `same`: the rest of a part that was changed in the middle. */
export type RunStep = Step & {
  same?: boolean;
  /** Of an empty workout: the machine of this part and the numbers that the person set. */
  machine?: Machine;
  set?: Numbers;
  /** Of a part that was added, so that Remove takes the right one. */
  id?: string;
  /** Without a length. It runs until "Next part" or "Finish". */
  open?: boolean;
  /** As it was before Easier or Harder. */
  base?: Step;
};

export type Numbers = { speed?: number; inc?: number; level?: number };

export type Running = {
  uid: string;
  /** An empty workout: no plan, the parts come as they are added. */
  free?: true;
  /** The workout that was asked for, which "Do as planned" belongs to. */
  asked?: string;
  startedAt: string;
  session: Session;
  /** The session has the name of the routine, which stays. */
  named?: boolean;
  steps: RunStep[];
  me: Me;
  /** `me` before Easier or Harder. */
  baseMe?: Me;
  /** Seconds of the clock at `since`. */
  at: number;
  /** When the clock last started, in ms. Null while paused. */
  since: number | null;
  /** Seconds left out of each step. */
  skipped: number[];
  planned: number;
  notch: number;
  eased: boolean;
  hurt: string | null;
  /** The second of the clock at which a pain made it easier. */
  easedAt?: number;
  over: boolean;
  marked?: Marked;
  /** What was answered on Finish so far, so that leaving or a stopped app loses nothing. */
  atFinish?: Said;
};

export type Said = {
  feel: Feel | null;
  answer: SaidAtFinish["answer"];
  /** The distance as it was typed, in km. */
  km?: string;
  /** The whole time as it was corrected, in minutes. */
  minutes?: number;
};

export type RunView = {
  running: Running;
  position: number;
  paused: boolean;
  over: boolean;
  step: RunStep;
  part: number;
  parts: number;
  left: number;
  /** Seconds of the part that is on. */
  spent: number;
  done: number;
};

export type Offer =
  | { state: "closed"; line: string }
  | { state: "done" }
  | { state: "never" }
  | {
      state: "offer";
      /** The workout that was asked for, also when another one stands in its place. */
      asked?: string;
      session: Session;
      min: number;
      /** Why it is another one or easier, or "". */
      line: string;
      /** Why what comes next is another one than last time, where `line` is "", or "". */
      why?: string;
      eased: boolean;
      /** "Do as planned" would change what is done. */
      can: boolean;
      /** An injury changed it, so the screen says "Do it anyway" and asks first. */
      injury: boolean;
    };

/** `name`: of the routine that is started, in place of the name of the session. */
export type StartWhat = { name?: string } & (
  | { machine: Machine }
  | { id: string }
  | { empty: Machine }
  | { timer: { pattern: TimerPattern; options?: TimerOptions } }
);

export type Started =
  | { state: "started"; uid: string }
  | { state: "running"; name: string }
  | { state: "closed"; line: string }
  /** A hard workout waits until some easy ones are done. */
  | { state: "locked" };

export type Finished = { state: "saved"; entry: Record_ } | { state: "short" } | { state: "none" };

export type Added = { state: "added" } | { state: "closed"; line: string } | { state: "none" };

export type Undo = { undo(): Promise<void> };

export type PlanView = {
  id: string;
  name: string;
  week: number;
  weeks: number;
  workouts: { id: string; done: boolean }[];
  next: string | null;
  /** The plan is finished. `then` is the plan that follows it, if there is one. */
  over: boolean;
  then: string | null;
};

export interface CardioServices {
  you(): Promise<You>;
  setSettings(next: Partial<CardioSettings>): Promise<void>;
  doctorSaidYes(): Promise<void>;
  setLevels(levels: Partial<Me>): Promise<void>;
  /** Null: the suggested length again. */
  setLength(machine: Machine, min: Length | null): Promise<void>;
  /** For today only. A warning sign is never skipped. */
  doAsPlanned(id: string, today: string): Promise<Undo>;
  suggest(
    today: string,
    machine: Machine,
  ): Promise<{
    first: string | null;
    more: string[];
    plan: string | null;
    /** The minutes that the rules give, also while another length is tapped. Null in a plan. */
    length: number | null;
  }>;
  /** Of these workouts, those that are still locked. They are not shown. */
  locked(today: string, ids: string[]): Promise<string[]>;
  follow(program: string): Promise<Undo>;
  /** The distance plans that ask for something first: whether it is there, else what is missing and the plan to it. */
  doors(today: string): Promise<Record<string, { ok: boolean; line: string; lead: string | null }>>;
  stopPlan(): Promise<Undo>;
  plan(today: string): Promise<PlanView | null>;

  /** `id`: a workout that somebody picked, in place of the suggested one. */
  today(today: string, machine?: Machine, id?: string): Promise<Offer>;
  start(what: StartWhat, today: string): Promise<Started>;
  running(): Promise<RunView | null>;
  pause(): Promise<void>;
  goOn(): Promise<void>;
  skip(): Promise<void>;
  /** Of an empty workout: a part behind the last one. Null minutes: until "Next part". */
  addPart(machine: Machine, minutes: number | null): Promise<Added>;
  /** Null: the part has begun or is gone. */
  removePart(id: string): Promise<{ undo(): Promise<Added> } | null>;
  /** Of an empty workout: ends the part that is on and starts the next one. */
  nextPart(): Promise<void>;
  /**
   * Of an empty workout: a number of the machine. `part` is the one that was on the screen, counted
   * from 1. A function gets the number as it is by then.
   */
  setNumber(
    key: keyof Numbers,
    value: number | ((old: number | undefined) => number),
    part?: number,
  ): Promise<void>;
  /** -1 is easier, 1 is harder. */
  change(by: -1 | 1): Promise<void>;
  /** Marked on the body at once. "stop": not even an easy version, so only finishing is left. */
  hurt(
    area: string,
    how: "little" | "worse",
    /** Gets how to take this pain back. The workout is then as it was before it. */
    keep?: (undo: Undo) => void,
  ): Promise<"eased" | "stop">;
  chestPain(): Promise<void>;
  /** Keeps what was answered on Finish with the running workout. */
  say(said: Said): Promise<void>;
  finish(
    uid: string,
    said?: { feel?: Feel | null; hurt?: string | null; km?: number; minutes?: number },
  ): Promise<Finished>;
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
