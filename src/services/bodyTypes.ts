import type { Muscle } from "../catalog/types";
import type { Body, Injury, InjuryArea, Mark, Moment, Side } from "../core/body";
import type { TrainingDay } from "../core/rested";
import type { WorkoutRecord } from "../core/workoutTypes";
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
  /** Whether a workout can't be read. Muscles can look rested then. */
  lostWorkouts(today: string): Promise<boolean>;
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
  /**
   * The day on which "It hurts" was last said about the muscle, in a workout or at Finish. The
   * mark keeps its old start, so this is kept beside it.
   */
  lastSaid(muscle: Muscle): Promise<string | null>;
  /** The workouts that say what comes next: without the lifts of a file from during an injury. */
  forTargets(workouts: WorkoutRecord[]): Promise<WorkoutRecord[]>;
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
