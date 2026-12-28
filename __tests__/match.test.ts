import otherNames from "../src/catalog/otherNames.json";
import { CATALOG, byId } from "../src/catalog/types";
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
  expect(matchServer(ours("1", "Face Pull", squat.id))).toBe(squat);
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

/** Names as Hevy and Strong write them, and ours for each. */
const NAMES: [name: string, ourId: string][] = [
  ["Bench Press (Barbell)", "barbell-bench-press"],
  ["Bench Press (Dumbbell)", "dumbbell-bench-press"],
  ["Incline Bench Press (Barbell)", "barbell-incline-bench-press"],
  ["Incline Bench Press (Dumbbell)", "dumbbell-incline-bench-press"],
  ["Decline Bench Press (Barbell)", "barbell-decline-bench-press"],
  ["Bench Press - Close Grip (Barbell)", "barbell-close-grip-bench-press"],
  ["Chest Press (Machine)", "machine-chest-press"],
  ["Chest Fly (Dumbbell)", "dumbbell-fly"],
  ["Butterfly (Pec Deck)", "pec-deck-fly"],
  ["Cable Fly Crossovers", "none"],
  ["Push Up", "push-up"],
  ["Chest Dip", "chest-dip"],
  ["Overhead Press (Barbell)", "barbell-overhead-press"],
  ["Overhead Press (Dumbbell)", "dumbbell-shoulder-press"],
  ["Shoulder Press (Dumbbell)", "dumbbell-shoulder-press"],
  ["Shoulder Press (Machine Plates)", "none"],
  ["Arnold Press (Dumbbell)", "dumbbell-arnold-press"],
  ["Lateral Raise (Dumbbell)", "dumbbell-lateral-raise"],
  ["Front Raise (Dumbbell)", "dumbbell-front-raise"],
  ["Reverse Fly (Dumbbell)", "dumbbell-reverse-fly"],
  ["Face Pull", "cable-face-pull"],
  ["Shrug (Barbell)", "barbell-shrug"],
  ["Upright Row (Barbell)", "barbell-upright-row"],
  ["Pull Up", "pull-up"],
  ["Chin Up", "chin-up"],
  ["Lat Pulldown (Cable)", "lat-pulldown"],
  ["Seated Cable Row - V Grip (Cable)", "none"],
  ["Seated Row (Cable)", "cable-seated-row"],
  ["Bent Over Row (Barbell)", "barbell-bent-over-row"],
  ["Dumbbell Row", "none"],
  ["T Bar Row", "none"],
  ["Deadlift (Barbell)", "barbell-deadlift"],
  ["Romanian Deadlift (Barbell)", "barbell-romanian-deadlift"],
  ["Sumo Deadlift", "barbell-sumo-deadlift"],
  ["Deadlift (Trap Bar)", "trap-bar-deadlift"],
  ["Squat (Barbell)", "barbell-back-squat"],
  ["Front Squat", "barbell-front-squat"],
  ["Hack Squat (Machine)", "hack-squat"],
  ["Goblet Squat", "none"],
  ["Leg Press (Machine)", "leg-press"],
  ["Bulgarian Split Squat", "none"],
  ["Lunge (Dumbbell)", "none"],
  ["Leg Extension (Machine)", "leg-extension"],
  ["Lying Leg Curl (Machine)", "lying-leg-curl"],
  ["Seated Leg Curl (Machine)", "seated-leg-curl"],
  ["Hip Thrust (Barbell)", "barbell-hip-thrust"],
  ["Standing Calf Raise (Machine)", "machine-standing-calf-raise"],
  ["Seated Calf Raise", "seated-calf-raise"],
  ["Bicep Curl (Barbell)", "barbell-curl"],
  ["Bicep Curl (Dumbbell)", "dumbbell-curl"],
  ["Hammer Curl (Dumbbell)", "dumbbell-hammer-curl"],
  ["Preacher Curl (Barbell)", "barbell-preacher-curl"],
  ["EZ Bar Biceps Curl", "ez-bar-curl"],
  ["Triceps Pushdown", "cable-triceps-pushdown"],
  ["Triceps Rope Pushdown", "cable-rope-triceps-pushdown"],
  ["Skullcrusher (Barbell)", "barbell-lying-triceps-extension"],
  ["Triceps Extension (Cable)", "none"],
  ["Plank", "plank"],
  ["Hanging Leg Raise", "hanging-leg-raise"],
  ["Cable Crunch", "cable-kneeling-crunch"],
  ["Russian Twist (Bodyweight)", "russian-twist"],
  ["Back Extension (Hyperextension)", "back-extension"],
  ["Kettlebell Swing", "kettlebell-swing"],
  ["Running", "running"],
  ["Cycling", "none"],
  ["Rowing Machine", "rowing-machine"],
];

test.each(NAMES)("%s is %s", (name, ourId) => {
  expect(matchServer(server("1", name))?.id ?? "none").toBe(ourId);
});

test("an equipment word counts wherever it stands, and as a whole word", () => {
  const names = ["Lateral Raise (Dumbbell)", "Dumbbell Lateral Raise", "Lateral Dumbbell Raise"];
  for (const name of names)
    expect(matchServer(server("1", name))?.id).toBe("dumbbell-lateral-raise");
  const said = server("1", "Lateral Raise", { equipment: ["dumbbell"] });
  expect(matchServer(said)?.id).toBe("dumbbell-lateral-raise");
  expect(matchServer(server("1", "Dumbbell Lateral Raise (Cable)"))).toBeNull();
  expect(matchServer(server("1", "Lateral Raise (Dumbbellish)"))).toBeNull();
});

test("a name that is only equipment stays whole", () => {
  expect(matchServer(server("1", "Rowing Machine"))?.id).toBe("rowing-machine");
  expect(matchServer(server("1", "Foam Roll"))).toBeNull();
  expect(matchServer(server("1", "Barbell"))).toBeNull();
});

test("what holds the body is ignored, and rings and straps are not", () => {
  const pullUp = (equipment: string[]) => matchServer(server("1", "Pull Up", { equipment }))?.id;
  expect(pullUp(["body only"])).toBe("pull-up");
  expect(pullUp(["pull-up bar"])).toBe("pull-up");
  expect(pullUp(["gymnastic rings"])).toBe("ring-pull-up");
  expect(pullUp(["suspension trainer"])).toBeUndefined();
});

test("no equipment said matches only a name that one of ours has", () => {
  expect(matchServer(server("1", "Lat Pulldown"))).toBeNull();
  expect(matchServer(server("1", "Lying Leg Curl"))).toBeNull();
  expect(matchServer(server("1", "Zercher Squat"))?.id).toBe("barbell-zercher-squat");
  expect(matchServer(server("1", "Zercher Squat", { equipment: ["body only"] }))).toBeNull();
});

test("no equipment said is not one of ours that says its load", () => {
  // Ours are `Stability Ball Leg Curl`, `Smith Machine Flat Bench Press`, `Treadmill Run` ...
  const names = ["Leg Curl", "Flat Bench Press", "Run", "Straight Leg Deadlift", "Toe Raise"];
  const bodyweight = ["Standing Leg Curls", "Single Leg Romanian Deadlift"];
  for (const name of [...names, ...bodyweight, "Torso Rotation", "Chest Stretch", "Adductor"])
    expect([name, matchServer(server("1", name))?.id]).toEqual([name, undefined]);
});

test("a name that others share is the bodyweight one, but not for the legs", () => {
  const find = (name: string, equipment: string[] = []) =>
    matchServer(server("1", name, { equipment }))?.id;
  expect(find("Plyo Push-Up")).toBe("plyometric-push-up");
  expect(find("Muscle Up")).toBe("muscle-up");
  expect(find("Bench Dip")).toBe("bench-dip");
  const legs = ["Forward Lunge", "Front Lunge", "Walking Lunge", "Glute Bridge", "Back Extension"];
  for (const name of [...legs, "Backward Lunge", "Static Lunge", "Plie Squat", "Donkey Calf Raise"])
    expect([name, find(name)]).toEqual([name, undefined]);
  expect(find("Forward Lunge", ["body only"])).toBe("forward-lunge");
  expect(find("Bulgarian Split Squat (Bodyweight)")).toBe("bulgarian-split-squat");
});

test("a weighted, assisted or easier version is not the plain one", () => {
  const plain = ["Pull Up", "Chin Up", "Push Up", "Chest Dip", "Triceps Dip", "Plank", "Sit Up"];
  for (const name of plain)
    for (const more of ["Weighted", "Assisted", "Knees", "Band"]) {
      const id = matchServer(server("1", name))!.id;
      expect(matchServer(server("1", `${name} (${more})`))?.id).not.toBe(id);
      expect(matchServer(server("1", `${more} ${name}`))?.id).not.toBe(id);
    }
});

test("every name of the list has an exercise, and other equipment turns it off", () => {
  for (const [name, id] of Object.entries(otherNames)) {
    if (id === null) continue;
    expect([name, byId(id)?.id]).toEqual([name, id]);
    expect([name, matchServer(server("1", name))?.id]).toEqual([name, id]);
  }
  const front = (equipment: string[]) => matchServer(server("1", "Front Squat", { equipment }))?.id;
  expect(front(["barbell"])).toBe("barbell-front-squat");
  expect(front(["dumbbell"])).toBe("dumbbell-front-squat");
  expect(front(["body only"])).toBeUndefined();
});

test("a name that isn't sure is no match, until the equipment is said", () => {
  const find = (name: string, equipment: string[] = []) =>
    matchServer(server("1", name, { equipment }))?.id;
  const unsure = Object.entries(otherNames).filter(([, id]) => id === null);
  expect(unsure.map(([name]) => name)).toEqual(["Body Saw", "Suitcase Deadlift"]);
  for (const [name] of unsure) expect([name, find(name)]).toEqual([name, undefined]);
  expect(find("Suitcase Deadlift", ["barbell"])).toBe("barbell-suitcase-deadlift");
  expect(find("Body Saw", ["foam roll"])).toBe("foam-roller-body-saw");
  expect(find("Lunge (Barbell)")).toBe("barbell-forward-lunge");
});

test("a link finds ours, though the name alone isn't sure", () => {
  const linked = ours("1", "Body Saw", "foam-roller-body-saw");
  expect(matchServer(linked)).toBe(byId("foam-roller-body-saw"));
});

test("every exercise of ours finds itself on a server, with and without its link", () => {
  const ids = CATALOG.map((e) => e.id);
  for (const source of ["sparkylifting", "Hevy"]) {
    const all = CATALOG.map((e) =>
      server(e.id, e.name, {
        source,
        source_id: e.id,
        equipment: e.equipment.length ? e.equipment : ["body only"],
      }),
    );
    expect(all.map((s) => matchServer(s)?.id)).toEqual(ids);
    const back = CATALOG.filter((_, i) => i % 40 === 0);
    const kind = source === "Hevy" ? "exact" : "linked";
    expect(back.map((e) => matchExercise(e, all))).toEqual(
      back.map((e) => ({ kind, serverId: e.id })),
    );
  }
  // Without equipment a name may find nothing, and never another one
  const bare = CATALOG.map((e) => [e.id, matchServer(server("1", e.name))?.id ?? e.id]);
  expect(bare).toEqual(ids.map((id) => [id, id]));
});

test("an own exercise that says bodyweight is not one that says nothing", () => {
  const own = (name: string, equipment: string[] = []): OwnExercise => ({
    id: "made-up-id",
    name,
    muscles: null,
    equipment,
    metric: "reps",
  });
  const said = server("1", "Rope Climb", { equipment: ["body only"] });
  expect(matchExercise(own("Rope Climb"), [said])).toEqual(exact("1"));
  expect(matchExercise(own("Bodyweight Rope Climb"), [said])).toEqual(exact("1"));
  expect(matchExercise(own("Bodyweight Squat"), [server("1", "Squat")])).toEqual(none);
  expect(matchExercise(own("Squat", ["barbell"]), [server("1", "Squat")])).toEqual(none);
  const hevy = server("1", "Rope Row (Cable)");
  expect(matchExercise(own("Rope Row", ["cable-machine"]), [hevy])).toEqual(exact("1"));
});

/** Imported names with the equipment their import says, and ours for each. */
const IMPORTED: [name: string, equipment: string[], ourId: string][] = [
  ["Bicep Curl (Cable)", [], "cable-curl"],
  ["Chest Dip (Assisted)", [], "assisted-chest-dip"],
  ["Pull Up (Assisted)", [], "assisted-pull-up"],
  ["Swimming (Pool)", [], "swimming"],
  ["Bear Walk 2", ["bodyweight"], "bear-crawl"],
  ["Push-Up Wide", ["body only"], "wide-grip-push-up"],
  ["Push-Ups - Close Triceps Position", ["body only"], "close-grip-push-up"],
  ["Elliptical", ["bodyweight"], "elliptical"],
];

test.each(IMPORTED)("imported %s is ours", (name, equipment, ourId) => {
  expect(matchServer(server("1", name, { equipment }))?.id ?? "none").toBe(ourId);
});

test("a name that is only equipment is not that with other equipment", () => {
  expect(matchServer(server("1", "Elliptical", { equipment: ["dumbbell"] }))).toBeNull();
  expect(matchServer(server("1", "Barbell", { equipment: ["bodyweight"] }))).toBeNull();
});

test.each([
  ["Hevy before a library", "Sit Up", "sit-up", "Hevy", "free-exercise-db"],
  ["Health Connect before a library", "Walking", "walking", "Health Connect", "wger"],
  ["Hevy before Health Connect", "Walking", "walking", "Hevy", "Health Connect"],
])("of two with the same name, %s", (_, name, ourId, first, second) => {
  const list = [server("2", name, { source: second }), server("1", name, { source: first })];
  expect(matchExercise(byId(ourId)!, list)).toEqual(exact("1"));
  expect(matchExercise(byId(ourId)!, [...list].reverse())).toEqual(exact("1"));
});

test("of two alike, the same one is taken in whatever order the server has them", () => {
  const list = [
    server("2", "Sit Up", { source: "wger" }),
    server("1", "Sit-Up", { source: "wger" }),
  ];
  expect(matchExercise(byId("sit-up")!, list)).toEqual(exact("1"));
  expect(matchExercise(byId("sit-up")!, [...list].reverse())).toEqual(exact("1"));
});

test("a treadmill that the server only calls a machine is our treadmill", () => {
  const walk = (equipment: string[]) => server("1", "Walking, Treadmill", { equipment });
  expect(matchServer(walk(["machine"]))?.id).toBe("treadmill-walking");
  expect(matchServer(walk([]))?.id).toBe("treadmill-walking");
  expect(matchServer(walk(["dumbbell"]))).toBeNull();
  // Only a treadmill: a cable is not a machine here
  expect(matchServer(server("1", "Bicep Curl (Cable)", { equipment: ["machine"] }))).toBeNull();
});
