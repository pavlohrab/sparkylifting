import type { SavedPart } from "../../src/core/pastSwims";
import type { PoolPart } from "../../src/core/poolTypes";

/** The first `count` sets of a finished part, or more like its last one, each with these amounts. */
export function withSets(saved: SavedPart, count: number, more: Partial<PoolPart> = {}): SavedPart {
  const { rows } = saved;
  const sets = Array.from({ length: count }, (_, at) => {
    const row = rows[at] ?? { ...rows.at(-1)!, at };
    return { ...row, done: true, part: { ...row.part, ...more } };
  });
  return { ...saved, rows: count ? sets : rows.map((row) => ({ ...row, done: false })) };
}
