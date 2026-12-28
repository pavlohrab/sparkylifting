import { render, screen } from "@testing-library/react-native";
import type { Change, DayItem } from "../src/core/targetTypes";
import { TodayList } from "../src/screens/TodayList";

const OUT = "It loads your left shoulder, so we leave it out until you say that it is healed.";
const change = (key: string, kind: Change["kind"], why: string): Change => ({
  ...{ key, name: key, kind, why },
});

test("the reason an injury leaves exercises out stands once, beside a lighter one", async () => {
  await render(
    <TodayList
      changes={[change("a", "out", OUT), change("b", "out", OUT), change("c", "light", "Longer.")]}
      items={[{} as DayItem]}
    />,
  );
  expect(screen.getAllByText(OUT)).toHaveLength(1);
  expect(screen.getAllByText("Left out")).toHaveLength(2);
  expect(screen.getByText("Lighter today")).toBeOnTheScreen();
});
