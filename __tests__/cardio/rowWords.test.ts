import { stepValues } from "../../src/cardio/core/stepValues";
import { SESSIONS } from "../../src/cardio/core/sessions";

test("the effort after the stroke rate has no capital", () => {
  const session = Object.values(SESSIONS).find((s) => s.machine === "row")!;
  const step = { sec: 60, effort: 1, name: "Easy", kind: "easy" as const, rate: [18, 20] };
  const [rate, effort] = stepValues(step as never, session, {});
  expect(`${effort!.big} ${rate!.unit}`).toBe("very easy strokes a minute");
});
