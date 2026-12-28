import { byId } from "../src/catalog/types";
import { matchExercise, matchServer } from "../src/core/match";
import type { ServerExercise } from "../src/core/match";
import type { OwnExercise } from "../src/core/routineTypes";

const bench = byId("barbell-bench-press")!;
const squat = byId("barbell-back-squat")!;

/** An exercise of the server, as Hevy's import leaves it: a name and no equipment. */
const server = (id: string, name: string, more: Partial<ServerExercise> = {}): ServerExercise => ({
  id,
  name,
  source: "Hevy",
  source_id: null,
  category: null,
  modality: null,
  health_activity_type: null,
  equipment: [],
  primary_muscles: [],
  secondary_muscles: [],
  instructions: [],
  ...more,
});

const ours = (id: string, name: string, sourceId: string, equipment: string[] = []) =>
  server(id, name, { source: "sparkylifting", source_id: sourceId, equipment });

const none = { kind: "none" };
const exact = (serverId: string) => ({ kind: "exact", serverId });

test("a linked exercise wins over one with the same name", () => {
  const list = [server("1", "Bench Press (Barbell)"), ours("2", "Renamed", bench.id)];
  expect(matchExercise(bench, list)).toEqual({ kind: "linked", serverId: "2" });
  expect(matchServer(list[1]!)).toBe(bench);
});

test("an exercise that another of ours made is not taken by its name", () => {
  const other = ours("1", "Bench Press (Barbell)", squat.id);
  expect(matchExercise(bench, [other])).toEqual(none);
  expect(matchServer(other)).toBe(squat);
});

test("Hevy's Bench Press (Barbell) is our barbell bench press, both ways", () => {
  const hevy = server("1", "Bench Press (Barbell)");
  expect(matchExercise(bench, [hevy])).toEqual(exact("1"));
  expect(matchServer(hevy)).toBe(bench);
});

test("Bench Press (Dumbbell) is not the barbell one", () => {
  const hevy = server("1", "Bench Press (Dumbbell)");
  expect(matchExercise(bench, [hevy])).toEqual(none);
  expect(matchServer(hevy)).not.toBe(bench);
});

test("a looser name is no match", () => {
  expect(matchExercise(squat, [server("1", "Squat")])).toEqual(none);
  expect(matchServer(server("1", "Squat"))).toBeNull();
  expect(matchServer(server("1", "Bench Press"))).toBeNull();
  expect(matchServer(server("1", "Bench Press (Close Grip)"))).toBeNull();
  expect(matchServer(server("1", "Bench Press (Barbell)", { equipment: ["dumbbell"] }))).toBeNull();
});

test("case, hyphens, plural s, double spaces and the server's equipment words", () => {
  expect(matchServer(server("1", "bench  press (barbells)"))).toBe(bench);
  expect(matchServer(server("1", "Barbell-Bench  Press", { equipment: ["barbell"] }))).toBe(bench);
  expect(matchServer(server("1", "Lat Pulldown (Cable)"))?.id).toBe("lat-pulldown");
});

test("our name counts before an alias, in whatever order the server has them", () => {
  const list = [server("1", "Bench Press (Barbell)"), server("2", "Barbell Bench Press (Barbell)")];
  expect(matchExercise(bench, list)).toEqual(exact("2"));
});

test("an own exercise matches by its name and the same equipment", () => {
  const climb: OwnExercise = {
    id: "made-up-id",
    name: "Rope Climb",
    muscles: null,
    equipment: [],
    metric: "reps",
  };
  expect(matchExercise(climb, [server("1", "rope climb")])).toEqual(exact("1"));
  expect(matchExercise(climb, [server("1", "rope climb", { equipment: ["machine"] })])).toEqual(
    none,
  );
  expect(matchExercise(climb, [ours("1", "rope climb", bench.id)])).toEqual(none);
});
