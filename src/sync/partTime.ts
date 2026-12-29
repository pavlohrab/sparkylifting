/**
 * The time that a person said for all sets of a part in the pool. SparkyFitness has no field for it,
 * and `duration_minutes` is there for every part, so it goes with the notes of the exercise. What
 * somebody wrote around it stays.
 */
const SENTENCE = /(^|\s)Time of all sets (\d+):([0-5]\d)(?!\d)/;

/** In seconds, or null when the notes don't say it. */
export function timeIn(notes: string | null | undefined): number | null {
  const [, , minutes, seconds] = SENTENCE.exec(notes ?? "") ?? [];
  return minutes === undefined ? null : Number(minutes) * 60 + Number(seconds) || null;
}

/** The notes with this time in them, or without one. */
export function withTime(
  notes: string | null | undefined,
  seconds: number | null | undefined,
): string | null {
  const old = notes ?? null;
  if (timeIn(old) === (seconds || null)) return old;
  if (!seconds) return old!.replace(SENTENCE, "").trim() || null;
  const said = `Time of all sets ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  if (timeIn(old) !== null) return old!.replace(SENTENCE, (_, before: string) => before + said);
  return old?.trim() ? `${old.trimEnd()}\n${said}` : said;
}
