import type { Muscle } from "../catalog/types";
import type { Body, Mark, Moment } from "../core/body";

export interface BodyServices {
  /** Without a soreness that is two days old. */
  read(today: string): Promise<Body>;
  /** Changes nothing for a muscle that has this mark already. Another kind takes its place. */
  mark(muscles: Muscle[], kind: Mark["kind"], now: Moment): Promise<{ undo(): Promise<void> }>;
  /** Closes the marks. An undo leaves out a muscle that was changed later. */
  unmark(muscles: Muscle[], now: Moment): Promise<{ undo(): Promise<void> }>;
}
