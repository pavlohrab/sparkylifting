import { NavigationContext } from "@react-navigation/native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import { type ComponentProps, useState } from "react";
import { BackHandler, Keyboard, StyleSheet } from "react-native";
import { Stepper } from "../src/ui/Stepper";

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: "light" },
}));

type More = Partial<ComponentProps<typeof Stepper>> & { start?: number; top?: number };
const typed = jest.fn();
const stepped = jest.fn();

/** A screen that keeps the number, as the builder does. */
function Sets({ start = 3, top = 1000, ...more }: More) {
  const [value, setValue] = useState(start);
  const step = (by: number) => () => {
    stepped(value + by);
    setValue(value + by);
  };
  return (
    <Stepper
      label="Sets"
      value={String(value)}
      onLess={value > 0 ? step(-1) : null}
      onMore={value < top ? step(1) : null}
      {...more}
    />
  );
}

const button = (name: string) => screen.getByRole("button", { name });
const number = (name: string) => screen.getByRole("adjustable", { name });
const down = (name = "More sets") => fireEvent(button(name), "pressIn");
const up = (name = "More sets") => fireEvent(button(name), "pressOut");
const wait = (ms: number) => {
  for (let gone = 0; gone < ms; gone += 5) act(() => jest.advanceTimersByTime(5));
};
const styleOf = (element: { props: { style?: unknown } }) =>
  StyleSheet.flatten(element.props.style as object) as Record<string, unknown>;

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  jest.useRealTimers();
});

describe("holding", () => {
  test("repeats after 400 ms, every 90 ms, and faster after ten steps", () => {
    render(<Sets />);
    down();
    wait(395);
    expect(stepped).not.toHaveBeenCalled();
    wait(5);
    expect(stepped).toHaveBeenCalledTimes(1);
    wait(85);
    expect(stepped).toHaveBeenCalledTimes(1);
    wait(5);
    expect(stepped).toHaveBeenCalledTimes(2);
    wait(8 * 90);
    expect(stepped).toHaveBeenCalledTimes(10);
    wait(45);
    expect(stepped).toHaveBeenCalledTimes(11);
    wait(45);
    expect(stepped).toHaveBeenLastCalledWith(15);
  });

  test("letting go or sliding off stops at once, and the release adds no step", () => {
    render(<Sets />);
    down();
    wait(490);
    up();
    expect(jest.getTimerCount()).toBe(0);
    fireEvent.press(button("More sets"));
    wait(1000);
    expect(stepped).toHaveBeenCalledTimes(2);
  });

  test("a tap is one step, also after a hold that slid off", () => {
    render(<Sets />);
    down();
    wait(400);
    up();
    fireEvent(button("More sets"), "touchStart");
    down();
    fireEvent.press(button("More sets"));
    up();
    expect(stepped).toHaveBeenCalledTimes(2);
  });

  test("less repeats too and stops at the end of the range", () => {
    render(<Sets start={2} />);
    down("Less sets");
    wait(3000);
    expect(stepped.mock.calls).toEqual([[1], [0]]);
    expect(jest.getTimerCount()).toBe(0);
  });

  test("a screen that is gone leaves no timer", () => {
    render(<Sets />);
    down();
    wait(600);
    expect(stepped).toHaveBeenCalledTimes(3);
    screen.unmount();
    expect(jest.getTimerCount()).toBe(0);
  });

  test("leaving the screen stops it", () => {
    let blur = () => {};
    const remove = jest.fn();
    const navigation = {
      addListener: (_: string, listener: () => void) => {
        blur = listener;
        return remove;
      },
    };
    render(
      <NavigationContext.Provider value={navigation as never}>
        <Sets />
      </NavigationContext.Provider>,
    );
    down();
    wait(490);
    act(() => blur());
    wait(1000);
    expect(stepped).toHaveBeenCalledTimes(2);
    screen.unmount();
    expect(remove).toHaveBeenCalled();
  });

  test("each step is a light haptic", () => {
    render(<Sets />);
    fireEvent.press(button("More sets"));
    down("Less sets");
    wait(490);
    up("Less sets");
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(3);
    expect(Haptics.impactAsync).toHaveBeenCalledWith("light");
  });
});

describe("typing", () => {
  const open = (more: More = {}, name = "Sets, 3") => {
    render(<Sets onType={typed} min={1} max={20} {...more} />);
    fireEvent.press(number(name));
    return screen.getByLabelText("Sets");
  };
  const enter = (text: string, more?: More, name?: string) => {
    const field = open(more, name);
    fireEvent.changeText(field, text);
    fireEvent(field, "submitEditing");
  };

  test("a tap on the number opens a marked field with number keys and Done", () => {
    const field = open();
    expect(field.props).toMatchObject({
      value: "3",
      keyboardType: "number-pad",
      returnKeyType: "done",
      selectTextOnFocus: true,
      autoFocus: true,
    });
  });

  test.each([
    ["12", 12],
    [" 7 ", 7],
    ["0", 1],
    ["99", 20],
  ])("Done takes %j as %i and closes the field", (text, taken) => {
    enter(text);
    expect(typed.mock.calls).toEqual([[taken]]);
    expect(screen.queryByLabelText("Sets")).toBeNull();
  });

  test.each(["", "  ", "x", "1.5", "-2", "2:00", "3"])("%j keeps the old value", (text) => {
    enter(text);
    expect(typed).not.toHaveBeenCalled();
    expect(number("Sets, 3")).toBeTruthy();
  });

  test.each([
    ["2:00", 120],
    ["120", 120],
    ["0:05", 5],
    ["99:00", 600],
  ])("seconds take %j as %i", (text, taken) => {
    enter(text, { value: "1:30", max: 600 }, "Sets, 1:30");
    expect(typed.mock.calls).toEqual([[taken]]);
  });

  test.each(["1:75", "1:", ":30"])("%j is no time", (text) => {
    enter(text, { value: "1:30", max: 600 }, "Sets, 1:30");
    expect(typed).not.toHaveBeenCalled();
  });

  test("a time is typed as plain seconds, with the unit behind it", () => {
    const field = open({ value: "2:00", max: 600 }, "Sets, 2:00");
    expect(field.props.value).toBe("120");
    expect(screen.getByText("s", { includeHiddenElements: true })).toBeTruthy();
    fireEvent.changeText(field, "90");
    fireEvent(field, "submitEditing");
    expect(typed.mock.calls).toEqual([[90]]);
  });

  test("a time that was only looked at stays", () => {
    enter("120", { value: "2:00", max: 600 }, "Sets, 2:00");
    expect(typed).not.toHaveBeenCalled();
  });

  test("a number has no unit behind the field", () => {
    open();
    expect(screen.queryByText("s", { includeHiddenElements: true })).toBeNull();
  });

  test("words of its own are said in place of the value", () => {
    render(<Sets value="1:30" spoken="1 minute 30 seconds" />);
    expect(number("Sets, 1 minute 30 seconds")).toBeTruthy();
  });

  test("a unit is seen and heard, and seconds take a time", () => {
    enter("1:00", { unit: "s", max: 600 }, "Sets, 3 seconds");
    expect(typed.mock.calls).toEqual([[60]]);
    expect(screen.getByText("3 s")).toBeTruthy();
  });

  test("a tap elsewhere takes the number, once", () => {
    const field = open();
    fireEvent.changeText(field, "5");
    fireEvent(field, "submitEditing");
    fireEvent(field, "blur");
    expect(typed).toHaveBeenCalledTimes(1);
  });

  test("leaving the field takes the number", () => {
    const field = open();
    fireEvent.changeText(field, "5");
    fireEvent(field, "blur");
    expect(typed.mock.calls).toEqual([[5]]);
  });

  test("Back that hides the keyboard takes the number", () => {
    let hide = () => {};
    const remove = jest.fn();
    jest.spyOn(Keyboard, "addListener").mockImplementation((_, listener) => {
      hide = listener as () => void;
      return { remove } as never;
    });
    fireEvent.changeText(open(), "5");
    act(() => hide());
    expect(typed.mock.calls).toEqual([[5]]);
    expect(remove).toHaveBeenCalled();
  });

  test("Back without a keyboard takes the number and stays on the screen", () => {
    let back: () => unknown = () => false;
    jest.spyOn(BackHandler, "addEventListener").mockImplementation((_, listener) => {
      back = listener as () => unknown;
      return { remove: jest.fn() };
    });
    fireEvent.changeText(open(), "5");
    let kept: unknown;
    act(() => {
      kept = back();
    });
    expect(kept).toBe(true);
    expect(typed.mock.calls).toEqual([[5]]);
  });

  test("less or more takes the number and does not step", () => {
    fireEvent.changeText(open(), "5");
    down();
    wait(1000);
    fireEvent.press(button("More sets"));
    up();
    expect(typed.mock.calls).toEqual([[5]]);
    expect(stepped).not.toHaveBeenCalled();
  });

  test("a field that is gone takes nothing", () => {
    const field = open();
    fireEvent.changeText(field, "5");
    const { onBlur } = field.props;
    screen.unmount();
    act(() => onBlur());
    expect(typed).not.toHaveBeenCalled();
  });

  test("without onType a tap opens nothing", () => {
    render(<Sets />);
    fireEvent.press(number("Sets, 3"));
    expect(screen.queryByLabelText("Sets")).toBeNull();
  });
});

describe("the screen reader", () => {
  const act_ = (name: string, actionName: string) =>
    fireEvent(number(name), "accessibilityAction", { nativeEvent: { actionName } });

  test("has one control with name and value that goes up and down", () => {
    render(<Sets />);
    expect(number("Sets, 3").props.accessibilityActions).toEqual([
      { name: "increment" },
      { name: "decrement" },
    ]);
    act_("Sets, 3", "increment");
    act_("Sets, 4", "decrement");
    act_("Sets, 3", "decrement");
    expect(number("Sets, 2")).toBeTruthy();
    for (const name of ["Less sets", "More sets"])
      expect(button(name).props.importantForAccessibility).toBe("no");
  });

  test("stays at the end of the range", () => {
    render(<Sets start={0} />);
    act_("Sets, 0", "decrement");
    expect(stepped).not.toHaveBeenCalled();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });
});

test("is easy to hit, and the value keeps its width on one line", () => {
  render(<Sets onType={typed} />);
  for (const name of ["Less sets", "More sets"]) {
    expect(styleOf(button(name)).width).toBeGreaterThanOrEqual(44);
    expect(styleOf(button(name)).minHeight).toBeGreaterThanOrEqual(44);
  }
  expect(styleOf(number("Sets, 3")).minHeight).toBeGreaterThanOrEqual(44);
  const shown = screen.getByText("3");
  expect(shown.props).toMatchObject({ numberOfLines: 1, adjustsFontSizeToFit: true });
  expect(styleOf(shown).fontVariant).toEqual(["tabular-nums"]);
  fireEvent.press(number("Sets, 3"));
  expect(styleOf(screen.getByLabelText("Sets")).minHeight).toBeGreaterThanOrEqual(44);
});

describe("a typed number", () => {
  const type = (name: string, text: string) => {
    fireEvent.press(number(name));
    const field = screen.getByLabelText("Sets");
    fireEvent.changeText(field, text);
    fireEvent(field, "submitEditing");
  };

  test.each(["62,5", "62.5"])("a weight typed as %s is 62.5", (text) => {
    render(<Sets start={20} unit="kg" onType={typed} />);
    fireEvent.press(number("Sets, 20 kg"));
    expect(screen.getByLabelText("Sets").props.keyboardType).toBe("decimal-pad");
    fireEvent.changeText(screen.getByLabelText("Sets"), text);
    fireEvent(screen.getByLabelText("Sets"), "submitEditing");
    expect(typed.mock.calls).toEqual([[62.5]]);
  });

  test.each(["6,5", "6.5"])("sets take no %s", (text) => {
    render(<Sets onType={typed} />);
    type("Sets, 3", text);
    expect(typed).not.toHaveBeenCalled();
    expect(number("Sets, 3")).toBeTruthy();
  });
});
