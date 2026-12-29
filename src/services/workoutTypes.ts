import type { Body, InjuryArea, Mark, Moment } from "../core/body";
import type { BodyState } from "../core/bodyState";
import type { Sport } from "../core/poolTypes";
import type { Routine, RoutineExercise } from "../core/routineTypes";
import type { LiveSession } from "../core/running";
import type { SwimPlan } from "../core/swimNow";
import type { FinishSnapshot } from "../core/snapshot";
import type { Hold } from "../core/targets";
import type { Change, DayItem, TargetView } from "../core/targetTypes";
import type { Feel, FinishAnswers, PainSaid, WorkoutRecord } from "../core/workoutTypes";
import type { Change as StoreChange } from "./store/storeTypes";

/** A routine as it is today. */
export type DayView = {
  routine: Routine;
  /** One for each exercise, in the order of the routine. */
  items: DayItem[];
  /** What isn't as planned, with the reason. */
  changes: Change[];
  /** By the key of the exercise, also for one that is left out. */
  targets: Record<string, TargetView>;
};

/**
 * What a first weight is worked out from. `workouts` are those of `body.forTargets`, with what hurt
 * in the ones that weren't finished.
 */
export type FirstFrom = {
  workouts: WorkoutRecord[];
  body: Body;
  today: string;
  suggest: boolean;
};

export type StartResult =
  | { state: "started" }
  /** Another workout is going on, and this is its name. */
  | { state: "running"; name: string }
  /** The body leaves out every exercise. */
  | { state: "left-out"; items: DayItem[] };

/** `added` also when it was in the workout already. */
export type AddResult =
  /** `before` is the workout just before a swap, for its Undo. */
  | { state: "added"; before?: Running }
  /** The body leaves it out, and nothing has changed. `item` has the reason and the question. */
  | { state: "left-out"; item: DayItem };

export type FinishResult = {
  /** The id of the `WorkoutRecord`. */
  sessionId: string;
  /** By the key of the exercise, what comes next time. One that is left out has no sets. */
  targets: Record<string, TargetView>;
  /** For a swim of a saved routine, one line on the next one. */
  why?: string;
};

/**
 * What a swim saves, from `finishSwim.ts`. The first three are those of a lift. `next` is the routine
 * for next time when it changes, and `parts` what it had before, for the snapshot.
 */
export type SwimFinisher = (
  r: Running,
  a: FinishAnswers,
  /** The body at Finish. */
  body: Body,
  now: Moment,
) => Promise<{
  record: WorkoutRecord;
  holds: Record<string, Hold | null>;
  marks: { opened: Mark[]; closed: Mark[] };
  next: StoreChange[];
  parts: FinishSnapshot["parts"];
  why: string | null;
}>;

/** The workout that is going on, as it is in its row. */
export type Running = {
  session: LiveSession;
  /** `null` for a routine that isn't saved. */
  routineId: string | null;
  sport: Sport;
  asPlanned: string[];
  /** The sets after which the person keeps the weight. */
  kept?: string[];
  /**
   * What `prepare` said at the start, or when an exercise came in, because the body can change during
   * the workout. An exercise that was taken out stays here.
   */
  day: DayView;
  /** The body at that time for each exercise in `day`, by its key. */
  states: Record<string, BodyState>;
  /** How many sets the saved routine has, by key. For others, the sets they came with. */
  planned: Record<string, number>;
  /** How many ticked sets of the plan the person took out, by key. No other set stands in for them. */
  removed?: Record<string, number>;
  /** What the person marked during the workout, once for each exercise. */
  hurt: SaidNow[];
  /**
   * The swim as it is written, with the finished rows in `done`. `null` for a lift, and a row from
   * before swims has none. What is swum is never in the row: `SwimServices.running` works it out.
   */
  pool?: SwimPlan | null;
  /** Kept here so a stop of the app loses no pain. It is in no record, and an old row has none. */
  atFinish?: SaidAtFinish;
};

/** What was tapped on the Finish screen and isn't saved yet. */
export type SaidAtFinish = {
  feel: Feel | null;
  answer: {
    /** What hurt, by the key of the exercise, with its place once it is chosen. */
    chosen: Record<string, InjuryArea | null>;
  };
  repeat: string[];
  minutes?: number;
};

/**
 * `pain.bar` always has the sets that hurt, because they can be taken out of the workout afterwards.
 * `doneThen` has all sets that were done then, as id and `completedAt`. `painSaid` in
 * `finishRecord.ts` makes of it what goes into the log. `seen` has the sets that were done at the last
 * tap, which are others when the first pain is the one that counts.
 */
export type SaidNow = {
  /** For its undo. */
  id?: string;
  key: string;
  name: string;
  area: InjuryArea;
  /** The areas of the pains before it in this exercise. Their marks stay too. */
  areasBefore?: InjuryArea[];
  pain: PainSaid;
  doneThen?: Record<string, string | null> | undefined;
  seen?: Record<string, string | null>;
};

export interface WorkoutServices {
  /**
   * The one way to a target. `asPlanned` has the keys that the person does as planned. For one
   * exercise it gets a routine with only that one. Writes nothing, and throws for a swim.
   */
  prepare(r: Routine, today: string, asPlanned: string[]): Promise<DayView>;
  /** Throws for a swim, and when it can't be saved. Nothing has started then. */
  start(r: Routine, today: string, asPlanned: string[]): Promise<StartResult>;
  /**
   * Writes this as the running one, or says what runs. `start` uses it too, and a swim starts with it.
   * Throws when it can't be saved.
   */
  begin(r: Running): Promise<StartResult>;
  /** The same object until something changes. A set with 0 kg can have a weight we don't know. */
  running(): Running | null;
  /**
   * It hurts, in the middle of the workout. In a swim `key` is not used. The open sets get lighter, the muscles are marked, and the
   * pain stays when the exercise goes or the workout is thrown away. A second one in the same exercise
   * takes the place of the first. `key` can also be an `entryId`. The reason for the sets is in
   * `day.targets`. Saving is as for `change`, and `saved` is false when the write failed.
   * `stillUnsaved` is called when the second try fails too. Throws without a running workout, and
   * when the exercise isn't in it. An undo keeps what was done or typed since then.
   */
  hurts(
    key: string,
    area: InjuryArea,
    today: string,
    stillUnsaved?: () => void,
  ): Promise<{ saved: boolean; undo(): Promise<void> }>;
  /**
   * Saves the workout, what to repeat and the marks in one write, and ends it. A second call gives
   * the first result. Throws when it can't be saved, and the workout goes on then. A swim is finished
   * by `SwimServices.finish`, which gives `swim`, and throws without it.
   */
  finish(a: FinishAnswers, today: string, swim?: SwimFinisher): Promise<FinishResult>;
  /**
   * What `finish` with these answers would give as `targets`. Writes nothing and never waits for a
   * write. `{}` when it can't be worked out.
   */
  preview(a: FinishAnswers, today: string): Promise<Record<string, TargetView>>;
  /** The `why` that `finish` with `swim` would give, or `null`. Writes nothing. */
  previewWhy(a: FinishAnswers, today: string, swim: SwimFinisher): Promise<string | null>;
  /**
   * Deletes a finished workout, of every sport. For the newest one, everything that its finish
   * changed goes back too. A second call gives the same Undo. Throws when it can't be saved.
   */
  remove(sessionId: string): Promise<{ undo(): Promise<void> }>;
  /** The result of the last `finish`, or `null`. */
  saved(): FinishResult | null;
  /**
   * Throws when the row can't be deleted, and the workout goes on then. What hurt stays in a row of
   * the kind `lost-pain`.
   */
  discard(): Promise<void>;
  /**
   * Every change of the running workout. `f` gives a new object. `running()` has it at once, and the
   * answer comes when it is saved. A write that fails is logged and tried once more after a few
   * seconds, and the next change writes it too. Without a running workout nothing happens. `back`
   * has the ids of sets that come back after a Remove, which don't count as new after a pain.
   */
  change(f: (r: Running) => Running, back?: string[]): Promise<void>;
  /** What a first weight is worked out from, as a workout that starts today does it. */
  firstFrom(today: string): Promise<FirstFrom>;
  /** After Suggest the next weight was switched. Only the exercises that aren't started change. */
  suggestChanged(today: string): Promise<void>;
  /**
   * The new exercise gets the open sets of the old one and the place after its ticked sets, or its
   * place when none is ticked. `key` can also be an `entryId`. `asPlanned` is for after the person
   * said yes. Only today changes, not the routine. Throws without a running workout, and when the old
   * exercise isn't in it.
   */
  swap(key: string, to: RoutineExercise, today: string, asPlanned: boolean): Promise<AddResult>;
  /** At the end and in no superset. The rest is as for `swap`. */
  add(e: RoutineExercise, today: string, asPlanned: boolean): Promise<AddResult>;
  /** After a start, a return, a change and an end. The answer stops it. */
  onChange(f: () => void): () => void;
  /** Once at the start of the app. Never throws. A row that can't be read stays in the file. */
  resume(): Promise<"resumed" | "none">;
}
