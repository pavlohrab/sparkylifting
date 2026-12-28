// Turns frames into a fixed set of paths, of which only `d` and the opacity change over time.
import type { Item, Paint } from "./geom";

export type Slot = { paint: Paint; d: string[]; o: number[] };
type Run = { key: string; paint: Paint; d: string; o: number };

const NONE = "M0 0";

/** Which way the first closed line of a path goes. Two that go against each other leave a hole. */
function winding(d: string): boolean {
  const n = (d.slice(0, d.indexOf("Z")).match(/-?\d*\.?\d+/g) ?? []).map(Number);
  let area = 0;
  for (let i = 0; i + 3 < n.length; i += 2) area += n[i]! * n[i + 3]! - n[i + 2]! * n[i + 1]!;
  return area > 0;
}

/** Neighbors with the same paint become one path, where that looks the same. */
function runs(items: Item[]): Run[] {
  const out: Run[] = [];
  for (const { d, paint, o } of items) {
    const way = paint.fill ? winding(d) : "";
    const key = `${JSON.stringify(paint)}${way}`;
    const last = out.at(-1);
    const whole = o === 1 && !(paint.fill && paint.stroke);
    if (last && whole && last.o === 1 && last.key === key) last.d += d;
    else out.push({ key, paint, d, o });
  }
  return out;
}

/** The shortest list of keys that holds both lists in their order. */
function join(a: string[], b: string[]): string[] {
  const long = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      long[i]![j] =
        a[i] === b[j] ? long[i + 1]![j + 1]! + 1 : Math.max(long[i + 1]![j]!, long[i]![j + 1]!);
    }
  }
  const out: string[] = [];
  let [i, j] = [0, 0];
  while (i < a.length || j < b.length) {
    if (a[i] === b[j]) {
      out.push(a[i]!);
      i++;
      j++;
    } else if (j >= b.length || (i < a.length && long[i + 1]![j]! >= long[i]![j + 1]!)) {
      out.push(a[i++]!);
    } else out.push(b[j++]!);
  }
  return out;
}

export function slots(frames: Item[][]): Slot[] {
  const all = frames.map(runs);
  let keys: string[] = [];
  let before = "";
  for (const each of all) {
    const own = each.map((run) => run.key);
    const text = own.join();
    if (text !== before) keys = join(keys, own);
    before = text;
  }
  const paints = new Map(all.flat().map((run) => [run.key, run.paint]));
  const out: Slot[] = keys.map((key) => ({
    paint: paints.get(key)!,
    d: new Array<string>(frames.length).fill(NONE),
    o: new Array<number>(frames.length).fill(1),
  }));
  all.forEach((each, f) => {
    let i = 0;
    for (const run of each) {
      while (keys[i] !== run.key) i++;
      out[i]!.d[f] = run.d;
      out[i]!.o[f] = Math.round(run.o * 100) / 100;
      i++;
    }
  });
  return out;
}
