/** "Easier" and "Go on easier" never raise a number, on every machine and from every kind of part. */
import { settings } from "../src/cardio/core/rules/settings";
import { SESSIONS } from "../src/cardio/core/sessions";
import type { Me, Session } from "../src/cardio/core/types";
import { eased, moves, notched, view } from "../src/cardio/services/clock";
import type { Running } from "../src/cardio/services/types";

const running = (session: Session, me: Me, at: number): Running => ({
  ...{ uid: "a", startedAt: "2026-01-05T10:00:00Z", session, steps: session.steps, me },
  ...{ at, since: null, skipped: [], planned: 0, notch: 0, eased: false, hurt: null, over: false },
});

const PEOPLE: Record<string, Me> = {
  new: {},
  lowest: {
    ...{ easy: 1.5, steady: 1.5, easyrun: 1.5, run: 1.5, S: 1, bikeS: 1, stairS: 24 },
  },
  "eight levels": { levels: 8, bikeLevels: 8, stairLevels: true, stairS: 2 },
  "own numbers": { E: 120, knob: true, showSteps: true },
  "watts and ramp": { watts: 120, ramp: true, maxInc: 6, spm: 130, rpm: 80 },
};

/** Each kind of part of each workout once, with its start on the clock. */
const PARTS = Object.values(SESSIONS).flatMap((session) => {
  const seen = new Set<string>();
  let at = 0;
  return session.steps.flatMap((step) => {
    const start = at;
    at += step.sec;
    const { sec: _, ...rest } = step;
    const kind = JSON.stringify(rest);
    if (!step.effort || seen.has(kind)) return [];
    seen.add(kind);
    return [{ session, start }];
  });
});

test("every machine is in the table", () => {
  expect([...new Set(PARTS.map((p) => p.session.machine))].sort()).toEqual(
    expect.arrayContaining(["bike", "climb", "ellip", "row", "run", "tread"]),
  );
});

test.each(Object.entries(PEOPLE))("no number goes the wrong way: %s", (_, me) => {
  const wrong: string[] = [];
  for (const { session, start } of PARTS) {
    const now = running(session, me, start + 1.8);
    const where = `${session.id} at ${start}`;
    const hurt = eased(now, "knee", 0);
    if (hurt && moves(now, hurt).up.length) wrong.push(`hurt ${where}: ${moves(now, hurt).up}`);
    /* where one notch can still take something down, "A little" does not leave it */
    if (hurt && !moves(now, hurt).down.length && moves(hurt, notched(hurt, -1, 0)).down.length)
      wrong.push(`hurt kept ${where}`);
    for (const by of [-1, 1] as const) {
      const made = moves(now, notched(now, by, 0));
      const against = by < 0 ? made.up : made.down;
      const along = by < 0 ? made.down : made.up;
      if (against.length && along.length) wrong.push(`${by} ${where}: ${against}`);
      if (against.length && !along.length) wrong.push(`${by} only against ${where}: ${against}`);
    }
  }
  expect(wrong.slice(0, 20)).toEqual([]);
});

const walk = SESSIONS["tread-walk-10m"]!;
const speed = (r: Running) => moves(r, r).after.speed;

test("a walk at the Easy speed goes on slower", () => {
  const now = running(walk, {}, 180);
  const hurt = eased(now, "knee", 0)!;
  expect(speed(now)).toBe(3.6);
  expect(speed(hurt)).toBe(3.4);
});

test("at the lowest speed nothing goes down, so nothing is promised", () => {
  const now = running(walk, { easy: 1.5, steady: 1.5 }, 180);
  expect(moves(now, eased(now, "knee", 0)!).down).toEqual([]);
  expect(moves(now, notched(now, -1, 0)).down).toEqual([]);
});

test("a pain makes no later part faster than Easier had left it", () => {
  let now = running(SESSIONS["tread-steady-46m"]!, {}, 798);
  for (const by of [1, -1, -1] as const) now = notched(now, by, 0);
  const speeds = (r: Running) =>
    r.steps.flatMap((s) => Array<number>(s.sec).fill(settings(s, r.me).speed ?? 0));
  const before = speeds(now);
  const after = speeds(eased(now, "arm", 0)!);
  expect(after.filter((v, sec) => v > before[sec]!)).toEqual([]);
});

/* A change cuts the part at a whole second, which here is just after the clock */
test("a place or Easier leaves the time that is left as it was", () => {
  const wrong: string[] = [];
  for (const { session, start } of PARTS) {
    const now = running(session, {}, start + 1.8);
    const { left } = view(now, 0);
    const hurt = eased(now, "knee", 0);
    const made = [hurt, hurt && eased(hurt, "arm", 0), notched(now, -1, 0), notched(now, 1, 0)];
    for (const after of made) {
      if (!after) continue;
      /* as read again after the app was killed */
      const read = view(JSON.parse(JSON.stringify(after)) as Running, 0).left;
      if (Math.abs(read - left) > 0.001) wrong.push(`${session.id} at ${start}: ${left} ${read}`);
    }
  }
  expect(wrong.slice(0, 20)).toEqual([]);
});

test("after a place or Easier the part on the screen is the changed one, also paused", () => {
  const wrong: string[] = [];
  for (const { session, start } of PARTS) {
    const now = running(session, {}, start + 1.8);
    for (const after of [eased(now, "knee", 0), notched(now, -1, 0)]) {
      if (!after || after.steps.length === now.steps.length) continue;
      const shown = view(after, 0);
      if (!shown.step.same || shown.part !== view(now, 0).part)
        wrong.push(`${session.id} at ${start}`);
    }
  }
  expect(wrong.slice(0, 20)).toEqual([]);
});
