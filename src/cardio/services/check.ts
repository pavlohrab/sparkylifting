/** Whether a workout can be done today, and what is done in its place. */
import {
  area,
  canPlace,
  capEffort,
  cut,
  easyVersion,
  sessionById,
  stairBreaks,
  swap,
  type DayPlace,
  type Health,
  type Me,
  type NextResult,
  type Session,
} from "../core";
import { column } from "./clock";

export type Checked =
  | { closed: true; line: string }
  | { closed: false; session: Session; line: string; eased: boolean };

export const WARNING = "You had chest pain. No cardio until a doctor says yes.";
const SUB: Record<string, [string, string, string]> = {
  tread: ["walk-w1-a", "tread-easy10", "an easy walk"],
  ellip: ["ellip-easy20", "ellip-first10", "an easy elliptical"],
  row: ["row-r3", "row-r3", "an easy row"],
};

type Today = {
  warning: boolean;
  health: Health | undefined;
  next: NextResult | null;
  areas: string[];
  place: DayPlace;
  me: Me;
};

export function check(ses: Session, t: Today): Checked {
  const closed = (line: string): Checked => ({ closed: true, line });
  if (t.warning) return closed(WARNING);
  if (t.health && !t.health.open) return closed(t.health.why);
  if (t.next?.kind === "closed" && (t.next.row === 1 || t.next.row === 3))
    return closed(t.next.why);
  let session = stairBreaks(ses, t.me);
  let line = "";
  let eased = false;
  const col = column(session);
  const limiting = t.areas.map(area).filter((a) => swap(col, [a]).ok !== "yes");
  if (limiting.length) {
    const sw = swap(col, limiting);
    const worst = limiting.find((a) => swap(col, [a]).ok === "no") ?? limiting[0]!;
    const why = `Your ${worst === "other" ? "body" : worst} hurts`;
    if (sw.ok === "easy") {
      session = cut(easyVersion(ses, { walk: true }), 20);
      line = `${why}, so easy today.`;
    } else {
      const sub = SUB[sw.instead ?? ""];
      if (!sub) return closed(`${why}, so no cardio of this kind today.`);
      const other = sessionById(ses.min <= 10 ? sub[1] : sub[0]);
      session = cut(easyVersion(other, { walk: true }), 20);
      line = `${why}, so ${sub[2]}.`;
    }
    eased = true;
  }
  const spot = canPlace(session, t.place);
  if ("easy" in spot) {
    session = easyVersion(session);
    line ||= spot.why;
    eased = true;
  }
  const max = Math.min(t.health?.max ?? 5, t.next?.max ?? 5);
  if (session.steps.some((s) => s.effort > max)) {
    session = capEffort(session, max);
    line ||= t.health?.why ?? "";
    eased = true;
  }
  const min = t.next?.id === ses.id ? t.next.min : undefined;
  if (min && min < session.min) {
    session = cut(session, min);
    line ||= t.next?.why ?? "";
  }
  return { closed: false, session, line, eased };
}
