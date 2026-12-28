/** A plan as text: paste it, look at it and use it. Or copy what an AI or a coach needs for one. */
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useRef, useState } from "react";
import {
  BackHandler,
  Clipboard,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type Body, type InjuryArea, momentOf } from "../core/body";
import { areasOf, sidesOf } from "../core/bodyState";
import { outBecause } from "../core/dayPlan";
import { aboutMe, planGuide } from "../core/planGuide";
import { type PlanFileRead, readPlanFile, writePlanFile } from "../core/planFile";
import { loadsArea, PARTS, type SwimLevel } from "../core/poolParts";
import type { PoolPart, PoolPartId } from "../core/poolTypes";
import type { Routine } from "../core/routineTypes";
import type { Plan } from "../core/week";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { BackBar } from "../ui/BackBar";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { Screen } from "../ui/Screen";
import { useToast } from "../ui/Toast";
import { useBody } from "./useBody";
import { setsText } from "./YourPlan";

const LEVELS: [SwimLevel, string][] = [
  [25, "25 m"],
  [50, "50 m"],
  [100, "100 m"],
  [200, "200 m"],
  [400, "400 m or more"],
];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** An injury of these holds back throwing until a doctor or physiotherapist said yes. */
const NO_THROWS: InjuryArea[] = ["shoulder", "arm", "head", "other"];

const failed = (what: string, error: unknown) =>
  addLog(`[Lifting] Could not ${what}: ${error}`, "ERROR");

/** Your plan as it is, when it has routines. */
type Yours = { plan: Plan; routines: Routine[] };

export function ImportPlan() {
  const { plan: plans, routines, history, settings } = useServices();
  const { show } = useToast();
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList>>();
  const insets = useSafeAreaInsets();
  const body = useBody();
  const [yours, setYours] = useState<Yours | null>(null);
  const [level, setLevel] = useState<SwimLevel | null>(null);
  const [about, setAbout] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [problems, setProblems] = useState<string[]>([]);
  const [read, setRead] = useState<PlanFileRead | null>(null);
  const busy = useRef(false);
  const today = momentOf(new Date()).day;

  // About me is written once, so that a change of the person stays
  const written = useRef(false);
  useEffect(() => {
    if (!body || written.current) return;
    Promise.all([
      plans.read(),
      routines.list(),
      history.lastSets(today),
      settings.swimLevel(),
    ]).then(
      ([plan, saved, lastSets, swim]) => {
        if (written.current) return;
        written.current = true;
        const inPlan = (plan?.order ?? []).flatMap((id) => saved.find((r) => r.id === id) ?? []);
        setYours(plan && inPlan.length ? { plan, routines: saved } : null);
        setLevel(swim);
        setAbout(
          aboutMe({
            routines: [...new Set(inPlan.map(({ name }) => name))],
            lastSets,
            level: swim,
            body,
            mayThrow: !body.injuries.some(({ area }) => NO_THROWS.includes(area)),
            goal: "",
            days: "",
            leaveOut: "",
          }),
        );
      },
      (error: unknown) => failed("read what About me needs", error),
    );
  }, [body, plans, routines, history, settings, today]);

  // Back goes from the preview to the text
  useEffect(() => {
    if (!read) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      setRead(null);
      return true;
    });
    return () => back.remove();
  }, [read]);

  const copy = (what: string, said: string) => {
    Clipboard.setString(what);
    show(said);
  };

  const check = () => {
    const next = readPlanFile(text);
    setProblems([...next.problems, ...(next.problems.length ? next.notes : [])]);
    if (!next.problems.length) setRead(next);
  };

  const swims = !!read?.routines.some(({ sport }) => sport !== "lift");

  const use = async () => {
    if (busy.current || !read) return;
    busy.current = true;
    try {
      if (swims && level) await settings.setSwimLevel(level);
      const { undo } = await plans.bringIn(read.routines, read.plan, today);
      navigation.popTo("Tabs");
      show(read.plan ? `${read.plan.name} is your plan now.` : "Routines added.", {
        undo: () =>
          void undo().then(
            (isBack) => {
              if (!isBack) show("You changed this plan, so it stays.");
            },
            (error: unknown) => {
              failed("bring the old plan back", error);
              show("Your old plan couldn’t be brought back.");
            },
          ),
      });
    } catch (error) {
      busy.current = false;
      failed("use the plan of a file", error);
      show("The plan couldn’t be saved. Try again.");
    }
  };

  return (
    <Screen>
      <BackBar
        title={read?.plan?.name ?? "Import a plan"}
        onBack={read ? () => setRead(null) : navigation.goBack}
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.inside, { paddingBottom: 24 + insets.bottom }]}
      >
        {read ? (
          <>
            <Preview read={read} body={body} today={today} />
            {swims && <LevelQuestion level={level} onChoose={setLevel} />}
          </>
        ) : (
          <>
            <Field label="Your plan" value={text} onChangeText={setText} short />
            {problems.map((problem) => (
              <Words key={problem} text={problem} color="redInk" />
            ))}
            <Button kind="main" label="Check the plan" disabled={!text.trim()} onPress={check} />
            <Field label="About me" value={about ?? ""} onChangeText={setAbout} />
            <Button
              kind="soft"
              icon="copy"
              label="Copy the instructions"
              disabled={about === null}
              onPress={() => copy(planGuide(about!), "Copied. Paste it to an AI or your coach.")}
            />
            {yours && (
              <Button
                kind="soft"
                icon="copy"
                label="Copy my plan"
                onPress={() =>
                  copy(
                    JSON.stringify(writePlanFile(yours.routines, yours.plan), null, 1),
                    "Your plan is copied.",
                  )
                }
              />
            )}
          </>
        )}
      </ScrollView>
      {read && (
        <View style={[styles.foot, { paddingBottom: 12 + insets.bottom }]}>
          {read.plan && yours && <Words text="This replaces your plan." />}
          <Button
            kind="main"
            label={read.plan ? "Use this plan" : "Add the routines"}
            disabled={swims && !level}
            onPress={() => void use()}
          />
        </View>
      )}
    </Screen>
  );
}

/** "your left shoulder" for what an exercise or part loads, or `null`. */
function loaded(routine: Routine, index: number, body: Body): string | null {
  if (routine.sport === "lift") {
    const because = outBecause(routine.exercises[index]!, body);
    return because?.replace(/ (is injured|are injured|hurts?)$/, "") ?? null;
  }
  const { part } = routine.parts[index]!;
  return partPlace(part, body);
}

function partPlace(part: PoolPartId, body: Body): string | null {
  const hurting = body.marks.filter(({ kind }) => kind === "hurt").map(({ muscle }) => muscle);
  const injured = body.injuries.find(({ area }) => loadsArea(part, area));
  const area =
    injured?.area ??
    areasOf({ ...body, injuries: [] }).find((each) => loadsArea(part, each, hurting, true));
  if (!area) return null;
  const [side, other] = injured ? sidesOf(body, area) : [];
  return `your ${other || !side ? "" : `${side} `}${area === "other" ? "injury" : area}`;
}

const partText = ({ repeats, meters, seconds, reps }: PoolPart) =>
  `${repeats} × ${[meters && `${meters} m`, seconds && `${seconds} s`, reps].filter(Boolean).join(", ")}`;

function Preview({ read, body, today }: { read: PlanFileRead; body: Body | null; today: string }) {
  const { colors } = useTheme();
  const { routines, plan, notes } = read;
  const daysOf = (id: string) => {
    const days = (plan?.sessions ?? []).flatMap(({ routineId, weekday }, index) =>
      routineId !== id ? [] : weekday === null ? `Day ${index + 1}` : DAYS[weekday]!,
    );
    return days.join(", ");
  };
  return (
    <>
      {plan?.note ? <Words text={plan.note} /> : null}
      {notes.map((note) => (
        <Words key={note} text={note} color="redInk" />
      ))}
      {routines.map((routine) => {
        const rows =
          routine.sport === "lift"
            ? routine.exercises.map((each) => [each.name, setsText(each)])
            : routine.parts.map((each) => [PARTS[each.part].name, partText(each)]);
        const days = daysOf(routine.id);
        return (
          <View key={routine.id}>
            <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
              {routine.name}
            </Text>
            {days !== "" && <Words text={days} color="ink2" />}
            {rows.map(([name, sets], i) => {
              const place = body && loaded(routine, i, body);
              return (
                <View key={i} style={[styles.row, { borderColor: colors.line }]}>
                  <View style={styles.line}>
                    <Text style={[styles.text, styles.grow, { color: colors.ink }]}>{name}</Text>
                    <Text style={[styles.sub, { color: colors.ink2 }]}>{sets}</Text>
                  </View>
                  {place ? <Words text={`Not today. It loads ${place}.`} color="redInk" /> : null}
                </View>
              );
            })}
          </View>
        );
      })}
    </>
  );
}

function LevelQuestion(p: { level: SwimLevel | null; onChoose: (level: SwimLevel) => void }) {
  const { colors } = useTheme();
  return (
    <View>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
        How far can you swim without stopping?
      </Text>
      <View style={styles.chips}>
        {LEVELS.map(([level, label]) => (
          <Chip
            key={level}
            label={label}
            on={p.level === level}
            onPress={() => p.onChoose(level)}
          />
        ))}
      </View>
    </View>
  );
}

function Words({ text, color = "ink" }: { text: string; color?: "ink" | "ink2" | "redInk" }) {
  const { colors } = useTheme();
  return <Text style={[styles.text, { color: colors[color] }]}>{text}</Text>;
}

/** A field for more than one line. A `short` one scrolls, the other shows all of its text. */
function Field(p: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  short?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Text
        accessible={false}
        importantForAccessibility="no"
        style={[styles.label, { color: colors.ink }]}
      >
        {p.label}
      </Text>
      <TextInput
        accessibilityLabel={p.label}
        multiline
        autoComplete="off"
        autoCorrect={false}
        value={p.value}
        onChangeText={p.onChangeText}
        style={[
          styles.input,
          p.short && styles.short,
          { color: colors.ink, borderColor: colors.soft2 },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  inside: { paddingHorizontal: SIZE.gutter, gap: 10 },
  grow: { flex: 1 },
  field: { gap: 6, marginTop: 14 },
  label: { fontFamily: FONT.bold, fontSize: SIZE.text },
  input: {
    minHeight: 96,
    padding: 14,
    borderWidth: 1.5,
    borderRadius: SIZE.fieldRadius,
    fontFamily: FONT.medium,
    fontSize: SIZE.text,
    textAlignVertical: "top",
  },
  short: { maxHeight: 160 },
  heading: { marginTop: 12, marginBottom: 6, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  row: { justifyContent: "center", minHeight: 48, paddingVertical: 9, borderBottomWidth: 1 },
  line: { flexDirection: "row", alignItems: "center", gap: 12 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  foot: { paddingHorizontal: SIZE.gutter, paddingTop: 12, gap: 8 },
});
