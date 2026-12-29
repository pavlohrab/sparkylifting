/** The pill of the tabs lies under the open one, also when that changes without a tap. */
import { render } from "@testing-library/react-native";
import * as Reanimated from "react-native-reanimated";
import { Tabs } from "../src/ui/Tabs";

test("the pill goes with a tab that was opened without a tap", async () => {
  const slide = jest.spyOn(Reanimated, "withSpring");
  const names = ["Lifting", "Pool"] as const;
  const view = await render(<Tabs names={names} open="Lifting" onOpen={() => {}} />);
  slide.mockClear();
  await view.rerender(<Tabs names={names} open="Pool" onOpen={() => {}} />);
  expect(slide).toHaveBeenCalledWith(1, expect.anything());
});
