import { byId } from "../src/catalog/types";
import type { CatalogExercise, Muscle } from "../src/catalog/types";
import { musclesOf, NO_BODY } from "../src/core/body";
import type { Body, InjuryArea } from "../src/core/body";
import { buildRoutine, fewest, suggest, today } from "../src/core/build";
import { leftOut } from "../src/core/dayPlan";
import { routineExercise } from "../src/core/routineTypes";
import { shorten } from "../src/core/shorten";
import { otherMovement, similar } from "../src/core/similar";

const injured = (area: InjuryArea): Body => ({
  ...NO_BODY,
  injuries: [
    {
      id: "injury-1",
      area,
      side: area === "back" ? null : "left",
      cleared: null,
      from: { day: "2026-12-01", at: "2026-12-01T10:00:00.000Z" },
      to: null,
    },
  ],
});
const SHOULDER = injured("shoulder");
const PRESS = "dumbbell-shoulder-press";
const WATCHED: Muscle[] = [
  "chest",
  "front-delts",
  "side-delts",
  "lats",
  "upper-back",
  "biceps",
  "triceps",
  "abs",
  "glutes",
  "quads",
  "hamstrings",
  "calves",
];

const ids = (list: CatalogExercise[]): string[] => list.map((each) => each.id);
const isLeftOut = ({ id, primary, secondary }: CatalogExercise, body: Body): boolean =>
  leftOut({ catalogId: id, muscles: { main: primary, helping: secondary } }, body);

describe("with an injury", () => {
  test("today has no press over the head for an injured shoulder", () => {
    const lifts = today("upper", 45, true, SHOULDER);
    expect(ids(lifts)).not.toContain(PRESS);
    expect(lifts.filter(({ pattern }) => pattern === "vertical-push")).toEqual([]);
    expect(ids(today("upper", 45, true, NO_BODY))).toContain(PRESS);
  });

  test("today fills the time when no lift of a movement is left", () => {
    const lifts = today("lower", 45, false, injured("knee"));
    expect(lifts.filter(({ mechanic }) => mechanic === "isolation")).not.toEqual([]);
  });

  test.each(["gym", "dumbbells", "none"] as const)(
    "a routine for chosen muscles has nothing that is left out, with %s",
    (kit) => {
      const muscles: Muscle[] = ["chest", "triceps", "side-delts"];
      const inTime = buildRoutine(muscles, 60, kit, SHOULDER);
      const short = fewest(muscles, kit, SHOULDER);
      const all = [...inTime.exercises, ...short.exercises.map(({ id }) => byId(id)!)];
      expect(all.length).toBeGreaterThan(0);
      expect(all.filter((each) => isLeftOut(each, SHOULDER))).toEqual([]);
      expect(inTime.noExercise).toContain("side-delts");
      expect(short.noExercise).toContain("side-delts");
    },
  );

  test.each(["gym", "none"] as const)(
    "fewest doesn't train an injured muscle with lifts where it helps, with %s",
    (kit) => {
      expect(fewest(["front-delts"], kit, SHOULDER)).toEqual({
        exercises: [],
        noExercise: ["front-delts"],
        sets: 0,
      });
    },
  );

  test("suggest gives four other lifts", () => {
    const routine = ["barbell-back-squat", "barbell-bench-press"];
    const found = suggest(routine, WATCHED, 4, SHOULDER);
    expect(found).toHaveLength(4);
    expect(ids(found)).not.toContain(PRESS);
    expect(ids(suggest(routine, WATCHED, 4, NO_BODY))).toContain(PRESS);
  });

  test("similar leaves out what loads the place", () => {
    const row = ids(similar("cable-seated-row", SHOULDER));
    expect(row[0]).toBe("barbell-bent-over-row");
    expect(row).not.toContain("cable-face-pull");
    expect(ids(similar("cable-seated-row", NO_BODY))).toContain("cable-face-pull");

    const back = injured("back");
    expect(similar("barbell-deadlift", back).filter((each) => isLeftOut(each, back))).toEqual([]);
    expect(similar("barbell-overhead-press", SHOULDER)).toEqual([]);
  });

  test("shorten drops what is left out before it counts the minutes", () => {
    const routine = [
      "dumbbell-shoulder-press",
      "barbell-back-squat",
      "leg-extension",
      "seated-leg-curl",
    ].map((id) => routineExercise(byId(id)!));
    // Two exercises with 2 sets take more than 5 minutes, so only the first two of the rest stay
    expect(shorten(routine, 5, SHOULDER).map(({ catalogId }) => catalogId)).toEqual([
      "barbell-back-squat",
      "leg-extension",
    ]);
  });
});

describe("otherMovement", () => {
  test("has another movement that loads nothing of the area, or of the exercise", () => {
    const shoulder = otherMovement("barbell-bench-press", "shoulder", NO_BODY);
    expect(shoulder.length).toBeGreaterThan(0);
    for (const { primary, secondary, pattern } of shoulder) {
      const muscles = [...primary, ...secondary];
      expect(muscles.filter((each) => musclesOf("shoulder").includes(each))).toEqual([]);
      expect(["horizontal-push", "vertical-push"]).not.toContain(pattern);
    }

    const any = otherMovement("barbell-bench-press", null, NO_BODY);
    expect(any.length).toBeGreaterThan(0);
    for (const { primary, secondary } of any) {
      const muscles: Muscle[] = [...primary, ...secondary];
      expect(muscles.filter((each) => ["chest", "front-delts", "triceps"].includes(each))).toEqual(
        [],
      );
    }
  });
});
