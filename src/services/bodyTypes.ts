import type { Muscle } from "../catalog/types";
import type { Body, Injury, InjuryArea, Mark, Moment, Side } from "../core/body";
import type { TrainingDay } from "../core/rested";
import type { LocalStore } from "./store/storeTypes";

type Done = { undo(): Promise<void> };

export interface BodyServices {
  /** The same service on another store, for a preview of what a write would do. */
  on(store: LocalStore): BodyServices;
  /**
   * Without a soreness that is two days old. The workouts go back a few days, or to the oldest
   * pain or injury that is over.
   */
  read(today: string): Promise<Body>;
  /** Changes nothing for a muscle that has this mark already. Another kind takes its place. */
  mark(muscles: Muscle[], kind: Mark["kind"], now: Moment): Promise<Done>;
  /** Closes the marks. An undo leaves out a muscle that was changed later. */
  unmark(muscles: Muscle[], now: Moment): Promise<Done>;
  /** Changes nothing when this side of the area is injured already. */
  addInjury(injury: Omit<Injury, "id" | "to">): Promise<Done>;
  /**
   * Throws when the injury isn't there. When the new side has an open injury already, the two
   * become this one, with the older start and the more careful `cleared`.
   */
  updateInjury(id: string, to: Partial<Pick<Injury, "side" | "cleared">>): Promise<void>;
  /** Closes the injury of this side only. An undo keeps what was corrected later. */
  healed(area: InjuryArea, side: Side | null, now: Moment): Promise<Done>;
  /** The answer "Yes, still" to whether a pain still hurts. */
  stillHurts(today: string): Promise<void>;
  /** The day of the last one. */
  lastAnswer(): Promise<string | null>;
  /** Whether to ask a phone that got its workouts from the server about injuries. */
  asksInjuries(): Promise<boolean>;
  /** The answer "No" to it. */
  noInjuries(): Promise<void>;
  /**
   * The day on which "It hurts" was last said about the muscle, in a workout or at Finish. The
   * mark keeps its old start, so this is how the question knows.
   */
  lastSaid(muscle: Muscle): Promise<string | null>;
  /** The workouts of the last `days` days with today, the newest first. */
  trainingDays(today: string, days: number): Promise<TrainingDay[]>;
  /**
   * How many marks and injuries can't be read, without those of `seenUnreadable`. Which muscles
   * they are for isn't known.
   */
  unreadable(): Promise<number>;
  /** The person marked again what can't be read now. The rows stay, and a new broken one counts. */
  seenUnreadable(): Promise<void>;
}
