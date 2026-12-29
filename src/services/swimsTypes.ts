import type { SwimLevel } from "../core/poolParts";
import type { RowChange } from "../core/poolRows";
import type { PoolPart, PoolPartId } from "../core/poolTypes";
import type { Routine } from "../core/routineTypes";
import type { SwimCard } from "../core/swimCards";
import type { Swimmer, SwimPlan, SwimRow } from "../core/swimNow";
import type { FinishAnswers } from "../core/workoutTypes";
import type { FinishResult, StartResult } from "./workoutTypes";

export type { SwimCard };

export type SwimSettings = {
  /** Everything about swimming and water polo shows only while this is true. */
  on: boolean;
  /** The longest swim without stopping. `null` until the person says it. */
  level: SwimLevel | null;
  /** Seconds per 100 m. */
  pace: number | null;
  poolMeters: number;
  /** The day of the last tap on No ball today. It counts on that day only. */
  noBallOn: string | null;
  /** The same for At team training today. */
  atTeamOn: string | null;
};

export type Repeats = number | ((ticked: number) => number);

export interface SwimServices {
  settings(): Promise<SwimSettings>;
  set(s: Partial<SwimSettings>): Promise<void>;
  /** What is known about you now. `comeback` is null until Task 19b. */
  swimmer(today: string): Promise<Swimmer>;
  /** `swimNow` with the swimmer and the buttons of today. */
  show(
    plan: Omit<SwimPlan, "noBall" | "easy" | "done" | "most">,
    today: string,
  ): Promise<SwimRow[]>;
  /** Whether a saved routine is for swimming or water polo. */
  hasPoolRoutines(): Promise<boolean>;
  /** Fits every saved pool routine to this level. */
  shortenRoutines(level: SwimLevel): Promise<void>;
  /**
   * The running swim is the running workout, so only one of the two runs. `easy`: only the easy
   * parts. `left-out`, with no items, when no part is left. Throws for a lift.
   */
  start(r: Routine, today: string, easy: boolean): Promise<StartResult>;
  /** A pool training with no part, named "Pool". */
  startEmpty(today: string): Promise<StartResult>;
  /** Puts a part at the end of the running swim. */
  addPart(part: PoolPart): Promise<void>;
  /** Changes a part that has nothing ticked, as it is written. */
  changePart(index: number, next: (part: PoolPart) => PoolPart): Promise<void>;
  /**
   * Corrects the distance, time, rest or intensity of a ticked part to what was swum. The routine
   * stays as it is. Never more than `atMost` of its card.
   */
  correctPart(index: number, next: (part: PoolPart) => PoolPart, today: string): Promise<void>;
  /** Ticks, changes, adds or removes one row of a part. */
  changeRows(index: number, change: RowChange, today: string): Promise<{ undo(): Promise<void> }>;
  /** The time of all sets of a part together, or none. */
  setTime(index: number, seconds: number | null): Promise<void>;
  /** The done rows of each part, from the last workout that had it, or the last one before a time. */
  lastRows(before?: string): Promise<Partial<Record<PoolPartId, PoolPart[]>>>;
  /** Takes a part with nothing ticked out of the running swim. */
  removePart(index: number): Promise<{ undo(): Promise<void> }>;
  /** The rows as they are today, one for each part of the plan. `null` when no swim runs. */
  running(today: string): Promise<SwimCard[] | null>;
  /**
   * The repeats of this card that are done, and 0 takes the tick out. Never more than its `of`,
   * and one more than that where the card says `more`. A function gets the repeats that are done
   * by then, so that no quick tap is lost.
   * A part that went into this card is finished with it.
   */
  tick(index: number, repeats: Repeats, today: string): Promise<void>;
  /** Not possible here: no deep corner from this part on. */
  notHere(index: number): Promise<{ undo(): Promise<void> }>;
  /**
   * Do as planned. Without something of the pool it does the part anyway, and for the body it says
   * yes to `ask`. A stage is never set aside, and a row without either stays as it is.
   */
  keep(index: number): Promise<{ undo(): Promise<void> }>;
  /** Takes the yes to `ask` of this card back, also long after the tap. */
  takeBack(index: number): Promise<void>;
  /**
   * Saves the swim, the marks and the routine for next time in one write, and ends it. A second
   * call gives the first result, and `WorkoutServices.saved` gives it too. Throws for a lift, and
   * when it can't be saved, and the swim goes on then.
   */
  finish(a: FinishAnswers, today: string): Promise<FinishResult>;
  /** The line on the next swim that `finish` would give, or `null`. Writes nothing. */
  preview(a: FinishAnswers, today: string): Promise<string | null>;
}
