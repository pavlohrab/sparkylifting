import { render, screen } from "@testing-library/react-native";
import { PARTS } from "../src/core/poolParts";
import type { PoolPartId } from "../src/core/poolTypes";
import { PoolFigure } from "../src/ui/PoolFigure";

test("every part of PARTS has a drawing, and the parts with low hands have both", async () => {
  const drawn = async (part: PoolPartId, lowHands = false) => {
    const view = await render(<PoolFigure part={part} moving={false} lowHands={lowHands} />);
    screen.getByRole("image", { name: `${PARTS[part].name}, drawing` });
    const paths = screen.getAllByTestId("pool-path").map((path) => String(path.props["d"]));
    await view.unmount();
    expect(paths.join("")).not.toMatch(/NaN|undefined|Infinity/);
    return paths;
  };
  for (const part of Object.keys(PARTS) as PoolPartId[]) {
    expect((await drawn(part)).length).toBeGreaterThan(10);
  }
  for (const part of ["jump", "lunge"] as const) {
    expect(await drawn(part, true)).not.toEqual(await drawn(part));
  }
});
