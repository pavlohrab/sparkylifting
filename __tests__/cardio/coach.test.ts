/** The cases of the mock's coach.test.mjs. Its voice and its bed of sound are not in core. */
import * as CC from "../../src/cardio/core/coach";
import * as rules from "../../src/cardio/core/rules/settings";
import { SESSIONS, timer } from "../../src/cardio/core/sessions";
import type {
  CoachLevel,
  Me,
  Session,
  Settings,
  Step,
  StepKind,
} from "../../src/cardio/core/types";

const CD = { sessions: SESSIONS };
/* the few calls of node:assert that the mock's tests use */
const assert = {
  equal: (a: unknown, b: unknown, note?: unknown) => expect([note, a]).toEqual([note, b]),
  notEqual: (a: unknown, b: unknown) => expect(a).not.toBe(b),
  deepEqual: (a: unknown, b: unknown, note?: unknown) => expect([note, a]).toStrictEqual([note, b]),
  ok: (a: unknown, note?: unknown) => {
    if (!a) throw new Error(`Not true: ${String(note ?? "")}`);
  },
  match: (a: string | undefined, b: RegExp) => expect(a).toMatch(b),
};
const me = { easy: 4.3, steady: 5.4, easyrun: 8, levels: 20, S: 7, ramp: true, spm: 120, E: 160 };
// the numbers as the sample has them
const settings = (s: Step, _me: Me): Settings => {
  const keys = ["speed", "inc", "lvl", "spm", "ramp", "rate", "split"] as const;
  return Object.fromEntries(
    keys
      .filter((k) => s[k] != null)
      .map((k) => [k, typeof s[k] === "object" && !Array.isArray(s[k]) ? 5 : s[k]]),
  );
};
const settingsOf = (s: Step) => rules.settings(s, me);

const st = (min: number, effort: number, kind: StepKind, more: Partial<Step> = {}): Step => ({
  sec: min * 60,
  effort,
  kind,
  name: kind,
  ...more,
});
const incs = [0, 2, 4, 6, 8, 6, 4, 2, 0];
const made = (s: Omit<Session, "name" | "who">): Session => ({ name: s.id, who: "some", ...s });
const small: Session[] = [
  {
    id: "stairs",
    machine: "tread",
    min: 20,
    steps: incs.map((inc, i) =>
      st(i % 8 ? 2 : 3, [2, 2, 3, 3, 4, 3, 3, 2, 2][i]!, i ? "work" : "warm", { speed: 3.6, inc }),
    ),
  },
  {
    id: "row-r1",
    machine: "row",
    lesson: true,
    min: 10,
    steps: [1, 1, 1, 1, 1, 1, 3, 1].map((m, i) => st(m, i === 2 || i === 5 ? 0 : 1, "drill")),
  },
  {
    id: "runs",
    machine: "run",
    min: 17,
    steps: [
      st(5, 2, "warm", { speed: 5.4 }),
      ...[1, 2, 3, 4].flatMap(() => [
        st(1, 4, "work", { speed: 9.5 }),
        st(1, 2, "easy", { speed: 5.4 }),
      ]),
      st(4, 1, "cool", { speed: 4.3 }),
    ],
  },
  {
    id: "climb",
    machine: "ellip",
    min: 30,
    steps: [
      st(5, 2, "warm", { lvl: 7, spm: 120, ramp: "low" }),
      st(20, 3, "work", { lvl: 10, spm: 130, ramp: "high" }),
      st(5, 1, "cool", { lvl: 5, spm: 110, ramp: "low" }),
    ],
  },
  {
    id: "short",
    machine: "row",
    min: 8,
    steps: [
      st(3, 2, "warm", { rate: [18, 20] }),
      ...[1, 2, 3].flatMap(() => [
        st(0.5, 4, "work", { rate: [24, 26], split: 146 }),
        st(0.5, 1, "easy", { rate: [18, 18] }),
      ]),
      st(2, 1, "cool", { rate: [18, 18] }),
    ],
  },
].map((s) => made(s as Omit<Session, "name" | "who">));
const all = [...small, ...Object.values(CD.sessions)];

const LIMIT = {
  start: 8,
  soon: 5,
  change: 5,
  safety: 6,
  end: 6,
  feel: 6,
  time: 3,
  tech: 5,
  cheer: 3,
};
const DONT =
  /now!|come on|don't stop|you can do more|great job|crushing|good form|weight|calorie|\bfat\b|\bfood\b|\blooks\b|missed/i;
// lines of section 3 and of review S4 that are longer than the table of section 2 allows
const LONG = [
  "When you are ready, set the incline to 0%. 3 minutes to cool down.",
  "1 minute left. Slow the belt down a little if you like.",
  "Let your arms swing. If you need the rail, use a lower hill.",
  "In 10 seconds, when you are ready, 0%. 3 minutes to cool down.",
];

const make = (
  s: Session,
  level: CoachLevel,
  pausePod = false,
  read: (step: Step, me: Me) => Settings = rules.settings,
) => CC.script(s, { level, pausePod, me, settings: read });
const own = new Set(all.flatMap((s) => s.steps.map((x) => x.say).filter(Boolean)));

test("no overlap, limits, words", () => {
  for (const s of all)
    for (const level of ["min", "normal", "talk"] as const)
      for (const on of [false, true]) {
        const lines = make(s, level, on);
        const lesson = s.lesson;
        for (const l of [...CC.before(s), ...lines]) {
          assert.ok(!DONT.test(l.text), `${s.id}: ${l.text}`);
          assert.ok(
            l.hold > 0 && l.text && !/undefined|NaN|object/.test(l.text),
            `${s.id}: ${l.text}`,
          );
        }
        for (let i = 1; i < lines.length; i++)
          assert.ok(
            lines[i - 1]!.t + lines[i - 1]!.hold <= lines[i]!.t + 1e-6,
            `${s.id} ${level} ${on} overlap at ${lines[i]!.t}: ${lines[i - 1]!.text} | ${lines[i]!.text}`,
          );
        if (!lesson)
          for (const l of lines)
            if (!LONG.includes(l.text) && !own.has(l.text))
              assert.ok(
                l.hold <= LIMIT[l.kind] + 1e-6,
                `${s.id} ${level} ${on} ${l.kind} ${l.hold}s: ${l.text}`,
              );
      }
});

test("every change of a number is announced", () => {
  for (const s of all.filter((x) => x.id !== "row-r1"))
    for (const on of [false, true]) {
      const lines = make(s, "min", on);
      let t = s.steps[0]!.sec;
      for (let i = 1; i < s.steps.length; t += s.steps[i++]!.sec) {
        const a = settingsOf(s.steps[i - 1]!),
          b = settingsOf(s.steps[i]!);
        if (
          s.steps[i]!.effort === 0 ||
          s.steps[i - 1]!.effort === 0 ||
          !Object.keys(b).some(
            (k) =>
              JSON.stringify(a[k as keyof Settings]) !== JSON.stringify(b[k as keyof Settings]),
          )
        )
          continue;
        assert.ok(
          lines.some(
            (l) => l.kind === "change" && l.t >= t - 10 && l.t <= t + Math.min(20, s.steps[i]!.sec),
          ),
          `${s.id} ${on}: nothing at ${t}`,
        );
      }
    }
  // the sample has its own levels, so the real rules must not read them
  const text = make(small[3]!, "min", false, settings)
    .map((l) => l.text)
    .join(" ");
  for (const w of ["level 10", "130 steps", "ramp high", "level 5", "ramp low"])
    assert.ok(text.toLowerCase().includes(w), w);
});

test("the safety lines fit in the 30 seconds before the clock", () => {
  for (const s of all) {
    const lines = CC.before(s);
    assert.ok(
      lines.length >= 2 && lines[0]!.t >= -30 && lines.at(-1)!.t + lines.at(-1)!.hold <= 0,
      s.id,
    );
  }
});

test("the coach says only the changes unless you ask for more", () => {
  for (const s of all) assert.deepEqual(CC.script(s, { me }), make(s, "min"), s.id);
});

test("after a rest, what is the same as before the rest is not news", () => {
  const walk = (k: number) => st(1, 2, "easy", { speed: k });
  const rest = st(1, 0, "rest");
  const s = made({
    id: "ladder",
    machine: "tread",
    min: 5,
    steps: [walk(4.3), rest, walk(4.3), rest, walk(5)],
  });
  const lines = CC.script(s, { me });
  const near = (t: number) => lines.filter((l) => l.t >= t - 15 && l.t < t + 10).map((l) => l.text);
  assert.deepEqual(near(120), ["10 seconds.", "Go on, easy."]);
  assert.ok(
    near(240).includes("10 seconds.") && near(240).some((x) => x.includes("speed 5")),
    near(240).join(" | "),
  );
  assert.ok(!lines.some((l) => /faster|speed goes up/.test(l.text)));
});

test("each level contains the one below", () => {
  for (const s of all) {
    const [a = [], b = [], c = []] = (["min", "normal", "talk"] as const).map((l) =>
      make(s, l).map((x) => x.t + x.text),
    );
    assert.ok(a.every((x) => b.includes(x)) && b.every((x) => c.includes(x)), s.id);
  }
});

// parts of a minute or less need more words, 15% is our choice
test("speech is under 12% of the time outside lessons, 15% with parts of a minute or less", () => {
  for (const s of all.filter((x) => !x.lesson)) {
    const total = s.steps.reduce((n, x) => n + x.sec, 0);
    const spoken = make(s, "talk").reduce((n, l) => n + l.hold, 0);
    assert.ok(
      spoken < total * (s.steps.some((x) => x.sec <= 60) ? 0.15 : 0.12),
      `${s.id}: ${((100 * spoken) / total).toFixed(1)}%`,
    );
  }
});

test("the two scripts of section 3", () => {
  assert.deepEqual(
    (["min", "normal", "talk"] as const).map((l) => make(small[0]!, l).length),
    [20, 26, 31],
  );
  assert.equal(make(small[1]!, "min").length, 33);
  assert.ok(
    make(small[0]!, "min", true).some(
      (l) => l.t === 290 && l.text === "In 10 seconds, when you are ready, 4%.",
    ),
  );
});

test("short steps and intervals", () => {
  const lines = make(small[4]!, "normal");
  assert.ok(lines.some((l) => l.text === "10 seconds." && l.t === 350));
  assert.ok(!lines.some((l) => l.kind === "soon" && l.t > 165 && l.t < 350));
  const runs = make(small[2]!, "normal");
  assert.ok(runs.some((l) => l.text === "Last one."));
});

test("digits on the screen, one number for one number, nothing said after the clock stops", () => {
  const words =
    /\b(two|four|five|six|eight|ten|fifteen|eighteen|twenty|thirty) (percent|seconds|minutes|strokes)\b|\bpoint (one|two|three|four|five|six|seven|eight|nine)\b/i;
  for (const s of all)
    for (const level of ["min", "normal", "talk"] as const)
      for (const on of [false, true]) {
        const total = s.steps.reduce((n, x) => n + x.sec, 0),
          lines = make(s, level, on);
        for (const l of lines) {
          assert.ok(!words.test(l.text), `${s.id}: ${l.text}`);
          assert.ok(!/ready,\.|\b(\d+) to \1\b/.test(l.text), `${s.id}: ${l.text}`);
          assert.ok(l.t <= total, `${s.id} ${level}: said at ${l.t} of ${total}: ${l.text}`);
        }
      }
  assert.match(make(CD.sessions.stairs!, "min").at(-1)!.text, /Step off when the belt has stopped/);
});

test("timer lines: go, rest, last round, 3 2 1", () => {
  const s = timer("30/30", { rounds: 3 });
  const lines = CC.script(s, {});
  const text = lines.map((l) => l.text);
  assert.equal(text.filter((x) => x === "Go.").length, 2);
  assert.ok(text.includes("Last round. Go."));
  assert.ok(text.includes("Rest."));
  assert.deepEqual(
    lines.filter((l) => l.t >= 207 && l.t < 210).map((l) => l.text),
    ["3", "2", "1"],
  );
  for (let i = 1; i < lines.length; i++)
    assert.ok(lines[i - 1]!.t + lines[i - 1]!.hold <= lines[i]!.t + 1e-6, lines[i]!.text);
  for (const x of text) assert.ok(!DONT.test(x), x);
  assert.ok(CC.before(s).length);
});

test("bike knob words are said", () => {
  const lines = CC.script(CD.sessions["bike-twohills"]!, { me: { knob: true } })
    .map((l) => l.text)
    .join(" ");
  assert.ok(lines.includes("Heavier, and slower legs."), lines);
});
