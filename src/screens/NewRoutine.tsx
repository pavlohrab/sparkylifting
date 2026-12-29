/** The sheets that lead to a new routine: the ways to start, and the questions of two of them. */
import { Fragment, type ReactNode, useMemo, useState } from "react";
import { AccessibilityInfo, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { MUSCLE_NAME } from "../catalog/labels";
import type { Machine } from "../cardio/core";
import { CARDIO } from "../cardio/switch";
import { byId, type Muscle } from "../catalog/types";
import { type Body } from "../core/body";
import { buildRoutine, fewest, type Kit } from "../core/build";
import { noneBecause } from "../core/liftRules";
import {
  type PoolRoutine,
  type Routine,
  type RoutineExercise,
  routineExercise,
} from "../core/routineTypes";
import { newUuid } from "../newUuid";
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
import { CardioList } from "./CardioList";
import { MACHINES } from "./cardioNames";
import { LevelGate } from "./LevelGate";
import { Figure } from "./PoolPartRow";
import { Pic } from "./Pic";
import { Group, PoolPlanList, usePoolPlans } from "./PoolPlans";
import { SPORT_NAME } from "./poolWords";
import { useBody } from "./useBody";

/** Without a routine it starts with an empty one. `note` says which muscles got no exercise. */
type OnStart = (start?: Routine, note?: string) => void;
type Minutes = 30 | 45 | 60;

const MINUTES = { "30 min": 30, "45 min": 45, "60 min": 60 } as const;
const TIMES = { "Fewest sets": null, ...MINUTES } as const;
const KITS = { Gym: "gym", Dumbbells: "dumbbells", "No equipment": "none" } as const;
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
  onImportHevy: () => void;
  /** Left out while swimming is off. */
  onPool?: ((sport: PoolRoutine["sport"], start?: PoolRoutine) => void) | undefined;
  onCardio: (machine: Machine) => void;
}) {
  const [step, setStep] = useState<"ways" | "muscles" | "cardio" | "pool">("ways");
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
          {p.onPool && (
            <Way
              picture={<Figure part="steady" moving={false} />}
              title="Pool"
              onPress={() => setStep("pool")}
            />
          )}
          {CARDIO && (
            <Way
              picture={<Still catalogId={MACHINES.tread.catalogId} name="Cardio" />}
              title="Cardio"
              onPress={() => setStep("cardio")}
            />
          )}
          <Way
            icon="copy"
            title="Import a plan"
            onPress={() => {
              close();
              p.onImport();
            }}
          />
          <Way
            icon="copy"
            title="Import from Hevy"
            onPress={() => {
              close();
              p.onImportHevy();
            }}
          />
          <Way icon="plus" title="Start with an empty routine" onPress={() => start()} />
        </View>
      </Sheet>
      <Muscles open={p.open && step === "muscles"} onClose={close} onBack={back} onStart={start} />
      <Sheet title="Cardio" open={p.open && step === "cardio"} onClose={close} onBack={back}>
        <CardioList
          onChoose={(machine) => {
            close();
            p.onCardio(machine);
          }}
        />
      </Sheet>
      {p.onPool && (
        <Sheet title="Pool" open={p.open && step === "pool"} onClose={close} onBack={back}>
          <LevelGate>
            <ReadyList
              onStart={(sport, routine) => {
                close();
                p.onPool?.(sport, routine);
              }}
            />
          </LevelGate>
        </Sheet>
      )}
    </>
  );
}

function Way(p: {
  icon?: IconName;
  /** In place of the icon. */
  picture?: ReactNode;
  title: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Press label={p.title} onPress={p.onPress} style={{ ...styles.way, borderColor: colors.line }}>
      <Pic>{p.icon ? <Icon name={p.icon} /> : p.picture}</Pic>
      <View style={styles.grow}>
        <Text style={[styles.name, { color: colors.ink }]}>{p.title}</Text>
      </View>
    </Press>
  );
}

/** Every ready-made one with what is left of it today, and an empty one. */
function ReadyList(p: { onStart: (sport: PoolRoutine["sport"], start?: PoolRoutine) => void }) {
  const swim = usePoolPlans("swim");
  const polo = usePoolPlans("polo");
  if (!swim || !polo) return null;
  return (
    <View>
      {(["swim", "polo"] as const).map((sport) => (
        <Fragment key={sport}>
          <Group name={SPORT_NAME[sport]} />
          <PoolPlanList
            sport={sport}
            plans={sport === "swim" ? swim : polo}
            icon={() => "chevron-right"}
            onPress={({ routine }) => p.onStart(sport, routine)}
          />
          {/* One each until a part can bring water polo into any pool routine */}
          <Way
            icon="plus"
            title={`Start an empty ${SPORT_NAME[sport].toLowerCase()} routine`}
            onPress={() => p.onStart(sport)}
          />
        </Fragment>
      ))}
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
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginVertical: 8 },
  heading: { marginTop: 18, marginBottom: 8, fontFamily: FONT.semibold, fontSize: SIZE.h3 },
});
