/** The column of a part's table beside the intensity, and what was done last time. */
import { intensityOf } from "../core/poolParts";
import type { ShownRow } from "../core/rowTypes";
import type { PoolPart } from "../core/poolTypes";
import type { SwimCard } from "../core/swimCards";
import { clock } from "./words";

/** What the table needs of a card, which a part of a finished swim has too. */
export type PartCard = Pick<SwimCard, "name" | "now" | "rows" | "time" | "canAddRow"> & {
  planned?: PoolPart;
  free?: boolean;
  /** Its time was saved as that of all its sets, also when it is a speed part. */
  ofAll?: boolean;
};

export type Column = {
  key: "meters" | "seconds" | "reps";
  head: "Lengths" | "Distance" | "Time" | "Reps";
  /** What one of the number is, in the unit that is stored. */
  each: number;
};

/** Lengths of this pool, or meters for a part that doesn't end at a wall. */
export function columnOf(rows: Pick<ShownRow, "part">[], poolMeters: number): Column {
  const part = rows[0]?.part;
  if (part?.meters) {
    return rows.every((row) => (row.part.meters ?? 0) % poolMeters === 0)
      ? { key: "meters", head: "Lengths", each: poolMeters }
      : { key: "meters", head: "Distance", each: 1 };
  }
  return part?.reps
    ? { key: "reps", head: "Reps", each: 1 }
    : { key: "seconds", head: "Time", each: 1 };
}

export const valueIn = ({ part }: Pick<ShownRow, "part">, { key, each }: Column): number =>
  (part[key] ?? 0) / each;

export const saidIn = (value: number, { head }: Column): string => {
  if (head === "Time") return clock(value);
  if (head === "Distance") return `${value}`;
  const one = head === "Lengths" ? "length" : "rep";
  return `${value} ${value === 1 ? one : `${one}s`}`;
};

/** "4, 70%" */
export function previousSaid(last: PoolPart | undefined, column: Column): string {
  const value = last?.[column.key];
  if (!last || !value) return "None";
  const amount = value / column.each;
  const said = column.head === "Time" ? clock(amount) : Math.round(amount * 10) / 10;
  return `${said}, ${intensityOf(last)}%`;
}
