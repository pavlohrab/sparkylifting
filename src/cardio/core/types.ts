/** The shapes of cardio: workouts, plans, the log and what the rules give back. */
import type { Muscle } from "../../catalog/types";
import type { InjuryArea } from "../../core/body";
import type { Feel } from "../../core/workoutTypes";

export type { Feel, InjuryArea, Muscle };

export type Machine = "tread" | "run" | "ellip" | "row" | "bike" | "climb";
export type SessionMachine = Machine | "timer";
export type Who = "beginner" | "some" | "fit";
export type StepKind = "warm" | "work" | "easy" | "cool" | "rest" | "drill";
export type Ramp = "low" | "mid" | "high";
/** Strokes a minute, from and to. */
export type Rate = readonly [number, number];

export type Speed = { of: "easy" | "steady" | "easyrun"; x: number; at?: number };

/** `effort` is 1 to 5, and 0 is rest off the seat. */
export type Step = {
  sec: number;
  effort: number;
  name: string;
  kind: StepKind;
  say?: string;
  speed?: Speed | number;
  inc?: number;
  run?: boolean;
  lvl?: number | null;
  spm?: number;
  ramp?: Ramp;
  pct?: number;
  back?: boolean;
  arms?: boolean;
  rate?: Rate | null;
  split?: number | null;
  m?: number;
  rpm?: number;
  stand?: boolean;
  stair?: boolean;
  slow?: boolean;
  stage?: number;
  /** km/h that Easier and Harder add. */
  plus?: number;
  /** A cap on the level, after "A little". */
  level?: number;
};

/** What a locked bike or stair workout asks for. `CR.met` reads it. */
export type Gate = {
  easy?: number;
  one?: number;
  rides?: number;
  after?: string[];
  times?: number;
};
export type Needs = { text: string; gate?: Gate };

export type SessionExtra = {
  hill?: boolean;
  lesson?: boolean;
  test?: boolean;
  needs?: Needs | null;
  hide?: boolean;
};

export type Session = SessionExtra & {
  id: string;
  machine: SessionMachine;
  name: string;
  line?: string;
  min: number;
  who: Who;
  steps: Step[];
  eased?: boolean;
  /** Only for the one timer. `work` is in seconds. */
  ex?: string;
  pattern?: TimerPattern;
  rounds?: number;
  effort?: number;
  work?: number;
};

export type TimerPattern = "minutes" | "20/40" | "30/30" | "60/60";
export type TimerOptions = {
  ex?: string;
  name?: string;
  rounds?: number;
  minutes?: number;
  easier?: boolean;
  hard?: boolean;
  lifted?: boolean;
};

export type PlanWeek = { s: string[]; light?: boolean; all?: boolean };
export type PlanRule = { must?: number };
export type Program = {
  id: string;
  machine: Machine;
  name: string;
  line: string;
  weeks: PlanWeek[];
  rule: PlanRule;
  needs?: Needs;
};

/** What the person's own numbers are. `E` is the rower's easy split in seconds per 500 m. */
export type Me = {
  easy?: number;
  steady?: number;
  easyrun?: number;
  maxInc?: number;
  run?: number;
  levels?: number;
  S?: number;
  ramp?: boolean;
  spm?: number;
  E?: number | null;
  bikeS?: number;
  bikeLevels?: number;
  knob?: boolean;
  rpm?: number;
  watts?: number;
  recumbent?: boolean;
  stairS?: number;
  stairLevels?: boolean;
  stairSlow?: number;
  /** "Show steps a minute" in Pause. */
  showSteps?: boolean;
  /** The longest without a stop. */
  minutes?: number;
};

/** The numbers to set on the machine for one step. */
export type Settings = {
  speed?: number;
  inc?: number;
  lvl?: number;
  spm?: number;
  ramp?: Ramp;
  rate?: Rate | null;
  split?: number | null;
  rpm?: number;
  knob?: string;
  watts?: number;
  stand?: boolean;
};

export type LogStep = {
  sec: number;
  effort: number;
  inc?: number;
  run?: boolean;
  arms?: boolean;
  stand?: boolean;
  speed?: number;
  split?: number;
  /** Of an empty workout, where another part can be on another machine. */
  machine?: Machine;
  /** Level or resistance, as it was set. */
  level?: number;
};

/** A day is a number that the caller counts. `hurt` is a body word, or a warning sign. */
type Said = {
  day: number;
  feel?: Feel | null;
  hurt?: string | null;
  better?: "gone" | "still" | null;
  eased?: boolean;
  /** The first one after a fever or an illness in bed. */
  ill?: boolean;
};

export type CardioEntry = Said & {
  kind?: undefined;
  id: string;
  machine: Machine;
  /** Seconds. */
  planned: number;
  done: number;
  steps: LogStep[];
  arms?: boolean;
  km?: number;
  gripping?: boolean;
  /** Of an empty workout, or of one machine in it. */
  free?: true;
};

/** What the one timer did. Only work counts in `sec`. */
export type TimerWork = {
  kind: "timer";
  ex?: string;
  sec: number;
  effort?: number;
  done: number;
};
export type TimerEntry = Said & TimerWork;

export type Entry = CardioEntry | TimerEntry;

/** A part of a routine with only minutes. `p` and `s` are the main and helping muscles. */
export type PlainEntry = {
  kind: "bike" | "stairs" | "ski";
  day?: number;
  ex?: string;
  done: number;
  p?: readonly Muscle[];
  s?: readonly Muscle[];
};

export type MuscleSource = Entry | PlainEntry;

/** The muscles of an exercise of the catalog, as `byId` of the catalog gives them. */
export type ExerciseLookup = (
  id: string,
) => { primary: readonly Muscle[]; secondary: readonly Muscle[] } | undefined;

export type MuscleMinutes = Partial<Record<Muscle, number>>;

export type Track = {
  id?: string;
  program?: string;
  machine?: Machine;
  start?: number;
  base?: string;
  /** Minutes that free workouts start at. */
  t?: number;
  skip?: number;
  /** Free workouts as the app offers them. `next` then works with their length. */
  asked?: boolean;
};

export type Today = {
  hurt?: string | string[];
  gone?: string | string[];
  checked?: string | string[];
  warning?: boolean;
  /** `true`, or the day of the yes, which covers only what came before. */
  doctor?: boolean | number;
  sore?: boolean;
  notRested?: boolean;
  ill?: boolean;
  /** 30 minutes of brisk walking without pain. */
  walked?: boolean;
  /** Injuries and pains from outside cardio that are over, each with the day it ended. */
  healed?: readonly { area: string; day: number }[];
  E?: number;
};

export type NextKind = "go" | "same" | "up" | "down" | "back" | "lighter" | "closed";

export type NextResult = {
  id?: string;
  week?: number;
  index?: number;
  min?: number;
  notch?: number;
  kind: NextKind;
  /** The number of the row in section 2.3. */
  row: number;
  why: string;
  max?: number;
  cut?: boolean;
  fresh?: boolean;
  /** One interval comes off a picked workout. */
  one?: boolean;
  held?: boolean;
  over?: boolean;
  now?: string | null;
  turned?: string;
  /** Another plan that a break leads to. */
  plan?: string;
};

export type DayPlace = {
  legs?: boolean;
  legsPrev?: boolean;
  legsNext?: boolean;
  sore?: boolean;
  notRested?: boolean;
  hardNext?: boolean;
  hardPrev?: boolean;
  back?: boolean;
  backPrev?: boolean;
  /** Minutes of a usual workout. */
  usual?: number;
};
export type Placement = { ok: true } | { easy: true; why: string };

/** Another machine than the ones of the mock's table columns, such as the columns of the timer. */
export type SwapColumn =
  | "tread"
  | "walk"
  | "incline"
  | "run"
  | "ellip"
  | "row"
  | "bike"
  | "climb"
  | "ski"
  | "rope"
  | "jump"
  | "floor"
  | "ropes"
  | "armerg";
export type Allowed = "yes" | "easy" | "no";
export type Swap = { ok: Allowed; say: string; instead: string | null; noStand?: boolean };

export type Break = {
  days: number | null;
  row: number;
  entry: boolean;
  max: number | null;
  week?: number;
  min?: number;
};

export type CoachLevel = "min" | "normal" | "talk";
export type LineKind =
  "start" | "soon" | "change" | "safety" | "end" | "feel" | "time" | "tech" | "cheer";
/** `t` is in seconds of the clock, below 0 before it starts. `hold` is how long it takes. */
export type CoachLine = { t: number; text: string; kind: LineKind; hold: number };
/** [seconds, lowest level, kind, text, short form of a change] */
export type ScriptRow = readonly [
  t: number,
  level: number,
  kind: LineKind,
  text: string,
  short?: string,
];

export type CoachOptions = {
  level?: CoachLevel;
  me?: Me;
  /** A podcast that pauses while the coach speaks. */
  pausePod?: boolean;
  settings?: (step: Step, me: Me) => Settings;
};
