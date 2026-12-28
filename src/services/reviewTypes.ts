import type { Down, Found } from "../core/review";
import type { Offer } from "../core/reviewOffer";
import type { RoutineExercise } from "../core/routineTypes";

/** `now` is the exercise as it is in the routine. */
export type ReviewItem = Found & {
  name: string;
  routineName: string;
  now: RoutineExercise;
  offer: Offer;
};

/** A routine with fewer sets for one time: `sets` in place of `of`. */
export type Lighter = { routineId: string; name: string; sets: number; of: number };

export type WeekReview =
  { kind: "changes"; items: ReviewItem[] } | ({ kind: "lighter"; down: Down } & Lighter);

type Done = { undo(): Promise<void> };

export interface ReviewServices {
  /** `null` when there is nothing to say, and when the review can't be worked out. */
  read(today: string): Promise<WeekReview | null>;
  /**
   * Changes the routine. Throws when the change no longer fits, such as after a new pain, and
   * nothing has changed then.
   */
  take(item: ReviewItem): Promise<Done>;
  /** Changes no routine. The next workout of it starts with fewer sets. */
  makeLighter(lighter: Lighter): Promise<Done>;
  /** The workout that waits with fewer sets. `null` when its routine is gone or has no set to lose. */
  lighter(): Promise<Lighter | null>;
  /**
   * For a lighter workout that waits since another start of the app, so there is no Undo of the tap.
   */
  dropLighter(): Promise<void>;
  /**
   * Done, until next Monday. `keys` are all that were shown: those of the items, or `lighter` for a
   * lighter workout.
   */
  close(keys: string[], today: string): Promise<void>;
}
