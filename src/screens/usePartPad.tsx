/** The number pad of a part in the pool: lengths, seconds or reps, intensity, and its time. */
import { intensityOf } from "../core/poolParts";
import { following } from "../core/poolRows";
import type { RowKey } from "../core/rowTypes";
import type { Intensity } from "../core/poolTypes";
import { isLastTime } from "../core/swimSpeed";
import { type Key, MOST, NumberPad, typed } from "../ui/NumberPad";
import type { Field } from "../ui/SetRow";
import { type Column, columnOf, type PartCard, valueIn } from "./partColumns";
import { usePad } from "./useSetPad";

/** A row of a part, or the time under its table where `at` is `null`. */
type Cursor = {
  part: number;
  at: number | null;
  field: Field;
  text: string | null;
  also: number[];
  /** As it was when the field was opened, because a number on its way can be one of whole lengths. */
  column?: Column;
  /** The last step and what it began from, because the next tap can come before it is saved. */
  step?: { from: string; to: number };
};

export type PartPad = ReturnType<typeof usePartPad>;

/** The same as the steppers of a part allow. */
const MOST_OF = { meters: 3000, seconds: 1800, reps: 30 };

const snapped = (percent: number) => Math.round(percent / 10) * 10;

export function usePartPad(p: {
  cards: PartCard[] | null;
  poolMeters: number;
  /** The swim is finished, so a number goes on to done rows too. */
  isSaved?: boolean;
  onValue: (part: number, at: number, key: RowKey, value: number, also: number[]) => void;
  onTime: (part: number, seconds: number | null) => void;
  onDone: (part: number, at: number) => void;
}) {
  const { cursor, setCursor, hide, row, list, content } = usePad<Cursor>(
    (c) => `${c.part} ${c.at}`,
  );
  const card = cursor ? p.cards?.[cursor.part] : undefined;
  const shown = card?.rows.find((each) => each.at === cursor?.at);
  const column = cursor?.column;

  const open = (part: number, at: number, field: Field) => {
    const rows = p.cards![part]!.rows;
    const column = columnOf(rows, p.poolMeters);
    const key = field === "intensity" ? "intensity" : column.key;
    setCursor({ part, at, field, text: null, also: following(rows, at, key, p.isSaved), column });
  };
  const openTime = (part: number) =>
    setCursor({ part, at: null, field: "amount", text: null, also: [] });

  /** The number that a step begins from. One that today can hold back is read again. */
  const steps = (stored: string, isKept: boolean) =>
    isKept && cursor?.step?.from === stored ? cursor.step.to : Number(stored);

  let pad = null;
  if (cursor && card && cursor.at === null) {
    const { part, text } = cursor;
    // The last one of a speed part is typed in seconds, and the time of all sets in minutes
    const isLast = isLastTime(card);
    const unit = isLast ? 1 : 60;
    const stored = card.time ? `${card.time / unit}` : "";
    const write = (value: number) => p.onTime(part, value > 0 ? Math.round(value * unit) : null);
    pad = (
      <NumberPad
        title={isLast ? "Last one, seconds" : "Time, minutes"}
        decimal={!isLast}
        nextLabel="Done"
        onKey={(key: Key) => {
          const next = typed(text, key, stored);
          setCursor({ ...cursor, text: next });
          write(Number(next));
        }}
        onStep={(by) => {
          const to = Math.min(MOST, Math.max(0, steps(stored, true) + by));
          setCursor({ ...cursor, text: null, step: { from: stored, to } });
          write(to);
        }}
        onNext={hide}
        onHide={hide}
      />
    );
  } else if (cursor && card && shown && column) {
    const { part, field, text, also } = cursor;
    const at = shown.at;
    const effort = field === "intensity";
    const stored = effort ? `${intensityOf(shown.part)}` : `${valueIn(shown, column)}`;
    const write = (value: number) => {
      if (!effort) {
        const most = MOST_OF[column.key];
        p.onValue(part, at, column.key, Math.min(most, value * column.each), also);
      }
      // "7" is on the way to "70"
      else if (value >= 45) {
        const percent = Math.min(100, Math.max(50, snapped(value))) as Intensity;
        p.onValue(part, at, "intensity", percent, also);
      }
    };
    const number = card.rows.findIndex((each) => each.at === at) + 1;
    pad = (
      <NumberPad
        title={`${effort ? "Intensity" : column.key === "seconds" ? "Seconds" : column.head}, set ${number}`}
        decimal={false}
        nextLabel={effort ? "Set done" : "Next"}
        onKey={(key: Key) => {
          const next = typed(text, key, stored);
          setCursor({ ...cursor, text: next });
          if (Number(next) > 0) write(Number(next));
        }}
        onStep={(by) => {
          const next = steps(stored, card.free !== false) + by * (effort ? 10 : 1);
          const to = effort ? Math.min(100, Math.max(50, next)) : Math.min(MOST, Math.max(1, next));
          setCursor({ ...cursor, text: null, step: { from: stored, to } });
          write(to);
        }}
        onNext={() => {
          if (!effort) return open(part, at, "intensity");
          if (!shown.done) p.onDone(part, at);
          hide();
        }}
        onHide={hide}
      />
    );
  }
  return { cursor, open, openTime, hide, pad, row, list, content };
}
