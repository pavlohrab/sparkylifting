import { CATALOG } from "../src/catalog/types";
import { isHelp } from "../src/core/assisted";

describe("isHelp", () => {
  it("is true for every exercise of the catalog where the weight is help", () => {
    const help = CATALOG.map(({ id }) => id).filter(isHelp);
    expect(help.sort()).toEqual([
      "assisted-chest-dip",
      "assisted-chin-up",
      "assisted-neutral-grip-pull-up",
      "assisted-pull-up",
      "assisted-triceps-dip",
      "band-assisted-ab-wheel-rollout",
      "band-assisted-dip",
      "band-assisted-pull-up",
      "cable-assisted-nordic-hamstring-curl",
    ]);
  });

  it("is false for other exercises and for an own exercise", () => {
    expect(isHelp("barbell-bench-press")).toBe(false);
    expect(isHelp(null)).toBe(false);
  });
});
