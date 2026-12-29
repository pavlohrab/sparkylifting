/** What a plan is, counted from its own weeks, so that a new plan brings only a name and a line. */
import { type Program, sessionById } from "../core";

const span = (counts: number[]) => {
  const [least, most] = [Math.min(...counts), Math.max(...counts)];
  return least === most ? `${least}` : `${least} to ${most}`;
};
const minutesOf = (id: string) => Math.round(sessionById(id).min);

/** "8 weeks, 3 workouts a week, 20 to 45 min". */
export function planFacts({ weeks }: Program): string {
  const minutes = weeks.flatMap(({ s }) => s.map(minutesOf));
  const each = span(weeks.map(({ s }) => s.length));
  return `${weeks.length} weeks, ${each} workouts a week, ${span(minutes)} min`;
}

/** A bar for each week, as high as its minutes, for the drawing of a workout. */
export function planShape({ weeks }: Program): { sec: number; effort: number }[] {
  const sums = weeks.map(({ s }) => s.reduce((sum, id) => sum + sessionById(id).min, 0));
  const most = Math.max(...sums);
  return sums.map((sum) => ({ sec: 1, effort: (sum / most) * 4 }));
}
