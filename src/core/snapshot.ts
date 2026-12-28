/**
 * What a finish changed, as it was before, so that the newest workout can be taken back. What can be
 * calculated from the log isn't here.
 */
import type { PoolPart } from "./poolTypes";
import type { Hold } from "./targets";
import type { TodayChoice } from "./week";

export type FinishSnapshot = {
  /** The id of the `WorkoutRecord`. */
  sessionId: string;
  finishedAt: string;
  /**
   * The old hold of each key that the finish changed, where `null` is none. A `null` for all of them
   * counts as no holds.
   */
  holds: Record<string, Hold | null> | null;
  /** The ids of the entries that the finish opened and closed. */
  marks: { opened: string[]; closed: string[] };
  choice: TodayChoice | null;
  /**
   * Of the pool routine that the finish changed, with the parts that it had before and those that the
   * finish gave it.
   */
  parts: { routineId: string; parts: PoolPart[]; left: PoolPart[] } | null;
};

export function isSnapshot(value: unknown): value is FinishSnapshot {
  const snapshot = value as FinishSnapshot | null;
  return (
    typeof snapshot?.sessionId === "string" &&
    !Number.isNaN(Date.parse(snapshot.finishedAt)) &&
    typeof snapshot.holds === "object" &&
    Array.isArray(snapshot.marks?.opened) &&
    Array.isArray(snapshot.marks.closed)
  );
}

/** The one that finished first comes first. The id decides between two of the same time. */
export const bySnapshotAge = (a: FinishSnapshot, b: FinishSnapshot): number =>
  Date.parse(a.finishedAt) - Date.parse(b.finishedAt) || (a.sessionId < b.sessionId ? -1 : 1);

export function newestSnapshot(all: FinishSnapshot[]): FinishSnapshot | null {
  return [...all].sort(bySnapshotAge).at(-1) ?? null;
}
