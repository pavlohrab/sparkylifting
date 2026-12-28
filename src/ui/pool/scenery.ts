// What stands around the swimmer: water, goals, signs, the wall and the ball.
import { faded, ink, type Item, moved, oval, type Paint, r2, scaled, shift, SURF } from "./geom";

const SIGNED: Paint = { stroke: "sign", width: 3.4 };
export const dark = (d: string) => [ink(d, SIGNED)];
export const arrow = (a: number, b: number, y: number) =>
  dark(
    `M${a} ${y}L${b} ${y}M${b - 7} ${y - 6}L${b} ${y}L${b - 7} ${y + 6}` +
      `M${a + 7} ${y - 6}L${a} ${y}L${a + 7} ${y + 6}`,
  );

// The half circles of the prototype as curves, so that they can be mirrored.
export const SIGNS = {
  turn: "M92 -16L140 -16C145 -16 149 -12 149 -7C149 -2 145 2 140 2L92 2M99 -4L92 2L99 8",
  turnback: "M126 -16L140 -16C145 -16 149 -12 149 -7C149 -2 145 2 140 2L92 2M99 -4L92 2L99 8",
  stopgo: "M88 -10L134 -10M127 -16L134 -10L127 -4M146 -18L146 -2M154 -18L154 -2",
  stopback: "M152 -10L106 -10M113 -16L106 -10L113 -4M94 -18L94 -2M86 -18L86 -2",
  roll: "M96 12C96 5 107 -1 120 -1C133 -1 144 5 144 12M150 5L144 12L136 8",
  break:
    "M80 2L120 2C125 2 129 -2 129 -7C129 -12 125 -16 120 -16C115 -16 111 -12 111 -7" +
    "C111 -2 115 2 120 2L160 2M153 -4L160 2L153 8",
  up: "M204 26L204 -8M197 -1L204 -8L211 -1",
};

/** The arrow of a length points where the swimmer goes. */
export const signs = (d: string, on: number): Item[] => [
  ...faded(dark(d), 1 - on),
  ...faded(moved(dark(d), shift(240, 0, 1, -1)), on),
];

const post = (d: string): Item[] => [
  ink(d, { stroke: "white", width: 6 }),
  ink(d, { stroke: "line", width: 1 }),
];
export const sideGoal: Item[] = [
  ...post("M206 104L206 0L236 0"),
  ink(
    "M213 6L213 102M221 4L221 102M229 4L229 102M208 22L236 22M208 40L236 40M208 58L236 58" +
      "M208 76L236 76M208 92L236 92",
    { stroke: "line", width: 1, soft: 0.35 },
  ),
];
export const bigGoal: Item[] = [
  ...post("M40 100L40 -8L200 -8L200 100"),
  ink(
    [60, 80, 100, 120, 140, 160, 180].map((x) => `M${x} -4L${x} 98`).join("") +
      [12, 32, 52, 72, 92].map((y) => `M44 ${y}L196 ${y}`).join(""),
    { stroke: "line", width: 1, soft: 0.16 },
  ),
];

export const poolWall: Item[] = [
  ink("M190 38L206 38L206 149L190 149Z", { fill: "wall", stroke: "line", width: 1 }),
  ink("M190 66L206 66M190 94L206 94M190 122L206 122", { stroke: "line", width: 1, soft: 0.4 }),
];

/** The edge of the pool. It lies over the water, because the pool ends there. */
export const edge = (x: number) =>
  moved(
    [
      ink("M0 38L90 38L90 153L0 153Z", { fill: "wall", stroke: "line", width: 1 }),
      ink(
        "M0 66L90 66M0 94L90 94M0 122L90 122M30 38L30 66M16 66L16 94M46 66L46 94M30 94L30 122" +
          "M16 122L16 150M46 122L46 150",
        { stroke: "line", width: 1, soft: 0.4 },
      ),
    ],
    shift(x, 0, 1, x < 120 ? -1 : 1),
  );

export const board: Item[] = [
  ink("M149 62L153 55Q172 51 187 53Q196 55 195 59Q191 63 178 64Z", {
    fill: "board",
    stroke: "line",
    width: 1.2,
  }),
  ink("M149 62Q172 59 195 59Q191 67 178 68L150 67Z", {
    fill: "boardSide",
    stroke: "line",
    width: 1.2,
  }),
];

export const buoy = ([x, y]: [number, number]) =>
  ink(oval(r2(x), r2(y), 9, 7), { fill: "cap", stroke: "line", width: 1 });

export const ball = ([x, y]: [number, number, ...unknown[]], r = 9, o = 1): Item[] =>
  faded(
    scaled(
      [
        ink(oval(0, 0, 9), { fill: "cap", stroke: "line", width: 1.2 }),
        ink("M-9 0Q0 5.4 9 0M0 -9Q5.4 0 0 9", { stroke: "seam", width: 1.3 }),
      ],
      r2(x),
      r2(y),
      r / 9,
    ),
    o,
  );

const SURFACE =
  `M-10 ${SURF}` +
  Array.from({ length: 15 }, (_, i) => {
    const x = -10 + i * 32;
    return `Q${x + 16} ${SURF + (i % 2 ? -4 : 4)} ${x + 32} ${SURF}`;
  }).join("");

/** The water behind the swimmer and the line of its surface in front. */
export const water = (t: number): [Item, Item] => {
  const m = shift(r2(-192 * (((t % 1) + 1) % 1)));
  const [body] = moved([ink(`${SURFACE}L470 160L-10 160Z`, { fill: "water", soft: 0.34 })], m);
  const [line] = moved([ink(SURFACE, { stroke: "white", width: 2.4, soft: 0.9 })], m);
  return [body!, line!];
};
/** The water seen from above. */
export const pool = ink("M-60 -90L360 -90L360 250L-60 250Z", { fill: "water", soft: 0.34 });

export const ripples = (t: number, l: [number, number][], w: number): Item[] =>
  l.flatMap(([x, y]) => {
    const p = (((x / w - t) % 1) + 1) % 1;
    const k = Math.min(1, p * 6, (1 - p) * 6);
    const wavelet = ink("M0 0Q8 -5 16 0Q24 5 32 0", { stroke: "white", width: 2.6 }, k * 0.85);
    return moved([wavelet], shift(r2(10 + p * (w - 46)), y));
  });

export const foam = (p: [number, number], t: number, k = 1): Item[] =>
  [0, 1, 2, 3].map((i) => {
    const q = (t * 3 + i / 4) % 1;
    const x = r2(p[0] - q * 16 - i * 2);
    const y = r2(p[1] - Math.sin(q * Math.PI) * (7 + i * 3));
    return ink(oval(x, y, r2(2.4 * (1 - q / 2.4))), { fill: "white" }, (1 - q) * k);
  });
