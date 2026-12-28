/** The sheets that lead to a new routine: the ways to start, and the questions of two of them. */
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { MUSCLE_NAME, musclesOf } from "../catalog/labels";
import { byId, type Muscle } from "../catalog/types";
import { momentOf, type Body } from "../core/body";
import { buildRoutine, fewest, type Kit, today, type TodayArea } from "../core/build";
import { noneBecause } from "../core/liftRules";
import { READY, type Ready, readyRoutine } from "../core/poolReady";
import {
  type PoolRoutine,
  type Routine,
  type RoutineExercise,
  routineExercise,
} from "../core/routineTypes";
import { addLog } from "../log";
import { newUuid } from "../newUuid";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { type BodyLevels, BodyMap } from "../ui/BodyMap";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { Icon, type IconName } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Sheet } from "../ui/Sheet";
import { Tabs } from "../ui/Tabs";
import { WATCHED } from "./Builder";
import { Still } from "./BuilderRow";
import { LevelGate } from "./LevelGate";
import { Figure } from "./PoolPartRow";
import { type Drawing, drawingOf, planOf, sizeText, SPORT_NAME } from "./poolWords";
import { useBody } from "./useBody";

/** Without a routine it starts with an empty one. `note` says which muscles got no exercise. */
type OnStart = (start?: Routine, note?: string) => void;
type Minutes = 30 | 45 | 60;

const MINUTES = { "30 min": 30, "45 min": 45, "60 min": 60 } as const;
const TIMES = { "Fewest sets": null, ...MINUTES } as const;
const KITS = { Gym: "gym", Dumbbells: "dumbbells", "No equipment": "none" } as const;
const AREAS = {
  "Whole body": "whole",
  "Upper body": "upper",
  "Lower body": "lower",
  Push: "push",
  Pull: "pull",
} as const satisfies Record<string, TodayArea>;
/** A routine for more muscles than this is named after a part of the body. */
const FEW_MUSCLES = 5;
const NAMED_MUSCLES = 3;
const LOWER_BODY: Muscle[] = [
  "hip-flexors",
  "glutes",
  "abductors",
  "adductors",
  "quads",
  "hamstrings",
  "calves",
  "shins",
];
/** They count for neither the upper nor the lower body. */
const CORE: Muscle[] = ["abs", "obliques", "lower-back"];
const PUSH: Muscle[] = ["chest", "front-delts", "side-delts", "triceps"];
const IN_AREA: Record<TodayArea, (muscle: Muscle) => boolean> = {
  whole: () => true,
  upper: (muscle) => !LOWER_BODY.includes(muscle) && !CORE.includes(muscle),
  lower: (muscle) => LOWER_BODY.includes(muscle),
  push: (muscle) => PUSH.includes(muscle),
  pull: (muscle) =>
    !PUSH.includes(muscle) && !LOWER_BODY.includes(muscle) && !CORE.includes(muscle),
};
/** So much of the screen the two bodies take, and all three questions fit under them. */
const BODY_HEIGHT = 0.21;
/** Their width for 1 of height. */
const BODY_SHAPE = 535 / 462;
/** From this text size on, "Dumbbells" is wider than a third of a small screen. */
const LARGE_TEXT = 1.15;

const keysOf = <Name extends string>(options: Record<Name, unknown>) =>
  Object.keys(options) as Name[];

/** "Chest, lats and biceps" */
function listed(muscles: Muscle[]): string {
  const names = muscles.map((muscle) => MUSCLE_NAME[muscle].toLowerCase());
  const last = names.pop() ?? "";
  return names.length ? `${names.join(", ")} and ${last}` : last;
}
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** After the muscles that got an exercise. */
function nameFor(muscles: Muscle[]): string {
  const limbs = muscles.filter((muscle) => !CORE.includes(muscle));
  if (!limbs.length && muscles.length === CORE.length) return "Core";
  if (muscles.length <= FEW_MUSCLES) return capital(listed(muscles.slice(0, NAMED_MUSCLES)));
  const lower = limbs.filter((muscle) => LOWER_BODY.includes(muscle)).length;
  if (!lower) return "Upper body";
  return lower === limbs.length ? "Lower body" : "Whole body";
}

const made = (name: string, exercises: RoutineExercise[]): Routine => ({
  id: newUuid(),
  name,
  folder: null,
  sport: "lift",
  exercises,
});

/** A sentence for each reason why these muscles get no exercise. */
function nothingFor(reasons: Map<string | null, Muscle[]>): string[] {
  return [...reasons].flatMap(([because, none]) =>
    because ? [`Nothing for ${listed(none)} while ${because}.`] : [],
  );
}

function reasonsFor(muscles: Muscle[], kit: Kit, body: Body) {
  const reasons = new Map<string | null, Muscle[]>();
  for (const muscle of muscles) {
    const because = noneBecause(muscle, kit, body);
    reasons.set(because, [...(reasons.get(because) ?? []), muscle]);
  }
  return reasons;
}

/** The exercises, the muscles that they are for, and a sentence for those that got none. */
function build(muscles: Muscle[], minutes: Minutes | null, kit: Kit, body: Body) {
  const { exercises, noTime, noExercise } =
    minutes === null ? fewestOf(muscles, kit, body) : inMinutes(muscles, minutes, kit, body);
  const kitWords = kit === "none" ? "without equipment" : "with this equipment";
  const reasons = reasonsFor(noExercise, kit, body);
  const notInKit = reasons.get(null);
  const note = [
    noTime.length && `${capital(listed(noTime))} didn’t fit in ${minutes} minutes.`,
    notInKit && `We found no exercise for ${listed(notInKit)} ${kitWords}.`,
    ...nothingFor(reasons),
  ];
  return {
    exercises,
    trained: muscles.filter((muscle) => ![...noTime, ...noExercise].includes(muscle)),
    note: note.filter(Boolean).join(" "),
  };
}
function inMinutes(muscles: Muscle[], minutes: Minutes, kit: Kit, body: Body) {
  const { exercises, ...none } = buildRoutine(muscles, minutes, kit, body);
  return { exercises: exercises.map(routineExercise), ...none };
}
function fewestOf(muscles: Muscle[], kit: Kit, body: Body) {
  const { exercises, noExercise } = fewest(muscles, kit, body);
  return {
    exercises: exercises.map(({ id, sets }) => ({ ...routineExercise(byId(id)!), sets })),
    noTime: [],
    noExercise,
  };
}

export function NewRoutine(p: {
  open: boolean;
  onClose: () => void;
  onStart: OnStart;
  onPlans: () => void;
  onImport: () => void;
  /** Left out while swimming is off. */
  onPool?: ((sport: PoolRoutine["sport"], start?: PoolRoutine) => void) | undefined;
}) {
  const [step, setStep] = useState<"ways" | "muscles" | "compound" | PoolRoutine["sport"]>("ways");
  const close = () => {
    setStep("ways");
    p.onClose();
  };
  const back = () => setStep("ways");
  const start: OnStart = (routine, note) => {
    close();
    p.onStart(routine, note);
  };
  return (
    <>
      <Sheet title="New routine" open={p.open && step === "ways"} onClose={close}>
        <View testID="ways">
          <Way
            icon="folder"
            title="Use a ready-made plan"
            onPress={() => {
              close();
              p.onPlans();
            }}
          />
          <Way
            icon="person-standing"
            title="Choose muscles and time"
            onPress={() => setStep("muscles")}
          />
          <Way
            icon="dumbbell"
            title="Compound lifts"
            text="You need a gym for these."
            onPress={() => setStep("compound")}
          />
          {p.onPool &&
            (["swim", "polo"] as const).map((sport) => (
              <Way
                key={sport}
                picture={<Figure part={sport === "swim" ? "steady" : "egg"} moving={false} />}
                title={SPORT_NAME[sport]}
                onPress={() => setStep(sport)}
              />
            ))}
          <Way
            icon="copy"
            title="Import a plan"
            onPress={() => {
              close();
              p.onImport();
            }}
          />
          <Way icon="plus" title="Start with an empty routine" onPress={() => start()} />
        </View>
      </Sheet>
      <Muscles open={p.open && step === "muscles"} onClose={close} onBack={back} onStart={start} />
      <Compound
        open={p.open && step === "compound"}
        onClose={close}
        onBack={back}
        onStart={start}
      />
      {p.onPool &&
        (["swim", "polo"] as const).map((sport) => (
          <Sheet
            key={sport}
            title={SPORT_NAME[sport]}
            open={p.open && step === sport}
            onClose={close}
            onBack={back}
          >
            <LevelGate>
              <ReadyList
                sport={sport}
                onStart={(routine) => {
                  close();
                  p.onPool?.(sport, routine);
                }}
              />
            </LevelGate>
          </Sheet>
        ))}
    </>
  );
}

function Way(p: {
  icon?: IconName;
  /** In place of the icon. */
  picture?: ReactNode;
  title: string;
  text?: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Press
      label={p.text ? `${p.title}, ${p.text}` : p.title}
      onPress={p.onPress}
      style={{ ...styles.way, borderColor: colors.line }}
    >
      {p.icon ? <Icon name={p.icon} /> : p.picture}
      <View style={styles.grow}>
        <Text style={[styles.name, { color: colors.ink }]}>{p.title}</Text>
        {p.text && <Text style={[styles.sub, { color: colors.ink2 }]}>{p.text}</Text>}
      </View>
    </Press>
  );
}

type ReadyRow = { ready: Ready; routine: PoolRoutine; size: string; drawing: Drawing | null };

/** Every ready-made one with what is left of it today, and an empty one. */
function ReadyList(p: { sport: PoolRoutine["sport"]; onStart: (start?: PoolRoutine) => void }) {
  const { sport } = p;
  const { swims } = useServices();
  const [rows, setRows] = useState<ReadyRow[] | null>(null);
  useEffect(() => {
    let gone = false;
    const today = momentOf(new Date()).day;
    const read = async () => {
      const swimmer = await swims.swimmer(today);
      return Promise.all(
        READY.filter((each) => each.sport === sport).map(async (ready) => {
          const folder = SPORT_NAME[sport];
          const routine = readyRoutine(ready, swimmer.level, newUuid(), folder);
          const shown = await swims.show(planOf(routine.parts, ready.place), today);
          const size = sizeText(shown, swimmer.pace);
          const drawing = drawingOf(shown, swimmer, ready.place);
          return { ready, routine, size, drawing };
        }),
      );
    };
    read().then(
      (next) => {
        if (!gone) setRows(next);
      },
      (error: unknown) => {
        addLog(`[Lifting] Could not show the ready-made routines: ${error}`, "ERROR");
        // Without today's sizes none of them is offered, and the empty one still is
        if (!gone) setRows([]);
      },
    );
    return () => {
      gone = true;
    };
  }, [swims, sport]);
  if (!rows) return null;
  return (
    <View>
      {rows.map(({ ready, routine, size, drawing }) => (
        <Way
          key={ready.name}
          picture={drawing && <Figure {...drawing} moving={false} />}
          title={ready.name}
          text={size}
          onPress={() => p.onStart(routine)}
        />
      ))}
      <Way icon="plus" title="Start with an empty routine" onPress={() => p.onStart()} />
    </View>
  );
}

type QuestionProps = { open: boolean; onClose: () => void; onBack: () => void; onStart: OnStart };

function Muscles({ open, onClose, onBack, onStart }: QuestionProps) {
  const { colors } = useTheme();
  const [muscles, setMuscles] = useState<Muscle[]>([]);
  const [time, setTime] = useState<keyof typeof TIMES>("45 min");
  const [kit, setKit] = useState<keyof typeof KITS>("Gym");
  const body = useBody(open);
  const { height } = useWindowDimensions();
  /** Why there is no routine. */
  const [problem, setProblem] = useState("");
  const levels = useMemo(
    () => Object.fromEntries(muscles.map((muscle) => [muscle, "main"])) as BodyLevels,
    [muscles],
  );
  const toggle = (muscle: Muscle) => {
    setProblem("");
    setMuscles((old) =>
      old.includes(muscle) ? old.filter((each) => each !== muscle) : [...old, muscle],
    );
  };
  const make = () => {
    if (!body) return;
    const { exercises, trained, note } = build(muscles, TIMES[time], KITS[kit], body);
    if (!exercises.length) {
      setProblem(note);
      AccessibilityInfo.announceForAccessibility(note);
      return;
    }
    onStart(made(nameFor(trained), exercises), note);
  };
  return (
    <Sheet
      title="Choose muscles and time"
      open={open}
      onClose={onClose}
      onBack={onBack}
      footer={
        <>
          {problem !== "" && <Text style={[styles.text, { color: colors.redInk }]}>{problem}</Text>}
          <Button
            kind="main"
            label={muscles.length ? "Make the routine" : "Choose a muscle first"}
            disabled={!muscles.length || !body}
            onPress={make}
          />
        </>
      }
    >
      <View
        testID="figures"
        style={[styles.figures, { maxWidth: Math.round(height * BODY_HEIGHT * BODY_SHAPE) }]}
      >
        <BodyMap levels={levels} onPress={toggle} />
      </View>
      <View testID="muscles" style={styles.chips}>
        {/* A tap on the body can choose a muscle that isn't one of the large ones. */}
        {[...new Set([...WATCHED, ...muscles])].map((muscle) => (
          <Chip
            key={muscle}
            label={MUSCLE_NAME[muscle]}
            on={muscles.includes(muscle)}
            onPress={() => toggle(muscle)}
          />
        ))}
      </View>
      <Heading text="How long" />
      <Choice
        names={keysOf(TIMES)}
        chosen={time}
        onChoose={(next) => {
          setProblem("");
          setTime(next);
        }}
      />
      {TIMES[time] === null && (
        <Text style={[styles.sub, { color: colors.ink2 }]}>
          Do this routine twice a week, so each muscle gets at least 4 sets.
        </Text>
      )}
      <Heading text="Equipment" />
      <Choice
        names={keysOf(KITS)}
        chosen={kit}
        onChoose={(next) => {
          setProblem("");
          setKit(next);
        }}
      />
    </Sheet>
  );
}

function Compound({ open, onClose, onBack, onStart }: QuestionProps) {
  const { colors } = useTheme();
  const [area, setArea] = useState<keyof typeof AREAS>("Whole body");
  const [time, setTime] = useState<keyof typeof MINUTES>("45 min");
  const body = useBody(open);
  const lifts = useMemo(
    () => (body ? today(AREAS[area], MINUTES[time], true, body) : []),
    [area, time, body],
  );
  const nothing =
    body && !lifts.length
      ? nothingFor(reasonsFor(WATCHED.filter(IN_AREA[AREAS[area]]), "gym", body)).join(" ")
      : "";
  return (
    <Sheet
      title="Compound lifts"
      open={open}
      onClose={onClose}
      onBack={onBack}
      footer={
        <>
          {nothing !== "" && <Text style={[styles.text, { color: colors.redInk }]}>{nothing}</Text>}
          <Button
            kind="main"
            label="Make the routine"
            disabled={!lifts.length}
            onPress={() => onStart(made(area, lifts.map(routineExercise)))}
          />
        </>
      }
    >
      <View style={styles.chips}>
        {keysOf(AREAS).map((name) => (
          <Chip key={name} label={name} on={name === area} onPress={() => setArea(name)} />
        ))}
      </View>
      <Heading text="How long" />
      <Choice names={keysOf(MINUTES)} chosen={time} onChoose={setTime} />
      <View style={styles.lifts}>
        {lifts.map((lift) => (
          <View key={lift.id} style={[styles.lift, { borderColor: colors.line }]}>
            <Still catalogId={lift.id} name={lift.name} />
            <View style={styles.grow}>
              <Text style={[styles.name, { color: colors.ink }]}>{lift.name}</Text>
              <Text style={[styles.sub, { color: colors.ink2 }]}>{musclesOf(lift)}</Text>
            </View>
          </View>
        ))}
      </View>
    </Sheet>
  );
}

function Heading({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
      {text}
    </Text>
  );
}

/** One of a few. Side by side, or in large text as chips that go on in the next line. */
export function Choice<Name extends string>(p: {
  names: Name[];
  chosen: Name;
  onChoose: (name: Name) => void;
}) {
  const { fontScale } = useWindowDimensions();
  if (fontScale <= LARGE_TEXT) return <Tabs names={p.names} open={p.chosen} onOpen={p.onChoose} />;
  return (
    <View style={styles.chips}>
      {p.names.map((name) => (
        <Chip key={name} label={name} on={name === p.chosen} onPress={() => p.onChoose(name)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  figures: { width: "100%", alignSelf: "center" },
  way: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 72,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  name: { fontFamily: FONT.semibold, fontSize: SIZE.h3 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  heading: { marginTop: 18, marginBottom: 8, fontFamily: FONT.semibold, fontSize: SIZE.h3 },
  lifts: { marginTop: 12 },
  lift: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 72,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
});
