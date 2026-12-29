/** The rows of a part of the running swim, as they are stored and as they are shown. */
import type { PoolPart } from "./poolTypes";

export const ROW_KEYS = ["meters", "seconds", "reps", "intensity"] as const;
export type RowKey = (typeof ROW_KEYS)[number];
export type RowValues = Pick<PoolPart, RowKey>;
/**
 * A value that isn't there is that of the part today. A done row has all of its own. `most`: what
 * it was ticked with, so that a correction with an injury gets no higher.
 */
export type PoolRow = RowValues & { done?: true; own?: RowKey[]; most?: RowValues };
/** `byHand`: rows were changed, added or removed, so the routine stays as it was. */
export type PartRows = { rows: PoolRow[]; byHand?: true };

/** A row as it is shown. `at` is its place among the stored rows. */
export type ShownRow = { at: number; done: boolean; part: PoolPart; own: RowKey[] };

/** What the rows need to know of the card of their part. */
export type RowCard = {
  now: PoolPart | null;
  ticked: number;
  of: number;
  free: boolean;
  atMost?: PoolPart;
  canAddRow?: boolean;
  rows: ShownRow[];
};
