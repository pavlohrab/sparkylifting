import { useColorScheme } from "react-native";

export type ColorName =
  | "bg"
  | "soft"
  | "soft2"
  | "line"
  | "ink"
  | "ink2"
  | "action"
  | "onAction"
  | "actionSoft"
  | "now"
  | "onNow"
  | "onNow2"
  | "green"
  | "greenSoft"
  | "red"
  | "redInk"
  | "orange"
  | "amber"
  | "amberSoft"
  | "body"
  | "bodyLine"
  | "bodyLow"
  | "bodyHelping"
  | "level1"
  | "level2"
  | "level3"
  | "shade"
  | "mus"
  | "goal"
  | "onGoal"
  | "timer"
  | "sel"
  | "onSel";

export type Theme = { dark: boolean; colors: Record<ColorName, string> };

const LIGHT: Theme = {
  dark: false,
  colors: {
    bg: "#fff",
    soft: "#e8f4fa",
    soft2: "#cbe1ec",
    line: "#dce9f0",
    ink: "#12344d",
    ink2: "#48677c",
    action: "#0b7a4b",
    onAction: "#fff",
    actionSoft: "#fbd13d",
    now: "#a9d8ef",
    onNow: "#12344d",
    onNow2: "#1f4c68",
    green: "#0b7a4b",
    greenSoft: "#dcf0cf",
    red: "#e2382b",
    redInk: "#bd2618",
    orange: "#f79a4b",
    amber: "#8a5a00",
    amberSoft: "#fff3cf",
    body: "#d5e4ec",
    bodyLine: "#fff",
    bodyLow: "#ee7066",
    bodyHelping: "#f79a4b",
    level1: "#7dbbdd",
    level2: "#2f7fb4",
    level3: "#0b7a4b",
    shade: "rgba(10,38,58,.55)",
    mus: "#0b7a4b",
    goal: "#fbd13d",
    onGoal: "#12344d",
    timer: "#f5a03a",
    sel: "#12344d",
    onSel: "#fff",
  },
};

const DARK: Theme = {
  dark: true,
  colors: {
    bg: "#0c1e2b",
    soft: "#16303f",
    soft2: "#28495c",
    line: "#1f3c4e",
    ink: "#eef6fa",
    ink2: "#a5c0cf",
    action: "#5fd19a",
    onAction: "#06251a",
    actionSoft: "#fbd13d",
    now: "#1c5270",
    onNow: "#eef6fa",
    onNow2: "#bfe0f0",
    green: "#5fd19a",
    greenSoft: "#174034",
    red: "#f0564a",
    redInk: "#ff8a80",
    orange: "#f5a460",
    amber: "#fbd13d",
    amberSoft: "#3a3113",
    body: "#37586b",
    bodyLine: "#0c1e2b",
    bodyLow: "#bf5650",
    bodyHelping: "#ffc08a",
    // Those of our prototype. Each one is brighter than the one before.
    level1: "#468db5",
    level2: "#86c3e4",
    level3: "#c2f7da",
    shade: "rgba(10,38,58,.55)",
    mus: "#5fd19a",
    goal: "#fbd13d",
    onGoal: "#12344d",
    timer: "#f5a03a",
    sel: "#eef6fa",
    onSel: "#0c1e2b",
  },
};

export function useTheme(): Theme {
  return useColorScheme() === "dark" ? DARK : LIGHT;
}

/** The same in both themes. Only for lines and areas, because no text can be read on or in them. */
export const SPORT_COLOR = { swim: "#46b7d6", polo: "#f6b05a" };

/** Each weight is its own family. Never set `fontWeight` next to it. */
export const FONT = {
  medium: "HankenGrotesk-Medium",
  semibold: "HankenGrotesk-SemiBold",
  bold: "HankenGrotesk-Bold",
};

export const SIZE = {
  touch: 44,
  gutter: 16,
  title: 38,
  heading: 32,
  h2: 19,
  h3: 16,
  text: 16,
  small: 14,
  button: 48,
  mainButton: 56,
  field: 52,
  buttonRadius: 28,
  sheetRadius: 20,
  toastRadius: 12,
  fieldRadius: 14,
};

/** Makes a button of 44 take touches on 48, and it looks the same. */
export const TOUCH_SLOP = { top: 2, bottom: 2 };

/**
 * The exercise pictures are drawn on a paper of 241 to 254, which shows as a gray square on a white
 * tile. This much brighter, it is white.
 */
export const PAPER = [{ brightness: 1.06 }];

/** For buttons and the toast. It goes 16% too far and comes back. */
export const SPRING = { mass: 1, stiffness: 720, damping: 27 };
/** A sheet moves much further than a button, so it hardly goes past its place. */
export const SHEET_SPRING = { mass: 1, stiffness: 230, damping: 25, energyThreshold: 1e-6 };
