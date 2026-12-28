// One moment of the drawing of a part.
import { PARTS } from "../../core/poolParts";
import type { PoolPartId } from "../../core/poolTypes";
import { apply, type Item, shift, SURF } from "./geom";
import { howOf, MOVES, type SceneName, type Variant } from "./how";
import { man, type Worked } from "./man";
import { longpass, zigzag } from "./above";
import { oneone, pass, post, press, type Scene } from "./pairs";
import { knee } from "./swim";
import * as s from "./scenery";

const SCENES: Record<SceneName, Scene> = { press, post, longpass, oneone, pass, zigzag };
const isScene = (move: string): move is SceneName => Object.hasOwn(SCENES, move);

const workedBy = (part: PoolPartId): Worked =>
  Object.fromEntries([
    ...PARTS[part].helping.map((muscle) => [muscle, "helping"]),
    ...PARTS[part].main.map((muscle) => [muscle, "main"]),
  ]);

/** The paths of a part at t, from 0 to 1 of its loop, from back to front. */
export function frame(part: PoolPartId, t: number, variant: Variant = {}): Item[] {
  const { move, options: o } = howOf(part, variant);
  const mu = workedBy(part);
  if (isScene(move)) {
    const [behind, front] = SCENES[move](t, mu);
    if (behind === null) return front;
    const [under, over] = s.water(t);
    return [...behind, under, ...front, over];
  }
  const P = MOVES[move](t, o);
  const scenery: Item[] = [
    ...(o.goal ? s.sideGoal : []),
    ...(o.keep && !o.nogoal ? s.bigGoal : []),
    ...(o.arrow ? s.arrow(120 - (o.aw ?? 36), 120 + (o.aw ?? 36), -14) : []),
  ];
  const arrows = { turn: s.SIGNS.turnback, stopgo: s.SIGNS.stopback };
  const own = part === "turn" || part === "stopgo" || part === "roll" || part === "break";
  if (o.arrow2) scenery.push(...s.signs(arrows[o.arrow2], P.sign ?? 0));
  else if (o.sign) scenery.push(...s.dark(s.SIGNS[o.sign]));
  else if (own) scenery.push(...s.dark(s.SIGNS[part]));
  if (P.wall) scenery.push(...s.poolWall);

  const front: Item[] = o.buoy ? [s.buoy(knee(P))] : [];
  if (o.wake || P.wake) {
    const speed = P.wake ? 4 : 1;
    // On the back the swimmer goes the other way, and the foam too.
    const back = (P.b ?? 1) < 0;
    const x = (back ? 240 - P.x : P.x) - 56;
    const foam = s.foam([x, SURF], t * speed, P.wake ?? 1);
    front.push(
      ...(back ? foam.map((item) => ({ ...item, d: apply(item.d, shift(240, 0, 1, -1)) })) : foam),
    );
  }
  const balls = o.drib
    ? [[P.x + 80, 57 + Math.sin(t * 4 * Math.PI) * 1.5, 8] as const]
    : (P.balls ?? []);
  const drawn = balls.flatMap(([x, y, r, op]) => s.ball([x, y], r, op));
  const mid = [...(P.board ? s.board : [])];
  if (P.ballBehind || o.drib) mid.push(...drawn);
  else front.push(...drawn);

  const [under, over] = s.water(t - (P.cam ?? 0) / 192);
  const edges = P.edges ?? o.edges ?? [];
  return [...scenery, under, ...man(P, mu, mid), ...front, over, ...edges.flatMap(s.edge)];
}
