import { act, render, screen } from "@testing-library/react-native";
import { PARTS } from "../src/core/poolParts";
import type { PoolPartId } from "../src/core/poolTypes";
import * as frames from "../src/ui/pool/frame";
import { PoolFigure } from "../src/ui/PoolFigure";

test("every part of PARTS has a drawing, and the parts with low hands have both", async () => {
  const drawn = async (part: PoolPartId, lowHands = false) => {
    const view = await render(<PoolFigure part={part} moving={false} lowHands={lowHands} />);
    screen.getByRole("image", { name: PARTS[part].name });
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

test("a drawing opened again moves at once, without its frames being made again", async () => {
  jest.useFakeTimers();
  const made = jest.spyOn(frames, "frame");
  const view = await render(<PoolFigure part="egg" moving />);
  await act(() => jest.advanceTimersByTimeAsync(2000));
  await view.rerender(<PoolFigure part="egg" moving={false} />);
  made.mockClear();
  await view.rerender(<PoolFigure part="egg" moving />);
  await act(() => jest.advanceTimersByTimeAsync(2000));
  expect(made).not.toHaveBeenCalled();
  made.mockRestore();
  jest.useRealTimers();
});
