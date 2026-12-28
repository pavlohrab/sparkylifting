/** The muscles of the week: the body, and the sets of each muscle with the goal. */
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import { useNavigation } from "@react-navigation/native";
import { useCallback, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { MUSCLES, type Muscle } from "../catalog/types";
import { type Level, levelIn, overview, type View as Shown } from "../core/overview";
import { poolMinutes } from "../core/poolParts";
import { setsPerMuscle } from "../core/volume";
import type { LiftingTabParamList } from "../navigation";
import type { Week } from "../services/historyTypes";
import { MAX_GOAL, MIN_GOAL, TRACKED } from "../services/remindersTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { type BodyLevels, BodyMap } from "../ui/BodyMap";
import { Chip } from "../ui/Chip";
import { MuscleTile } from "../ui/MuscleTile";
import { Stepper } from "../ui/Stepper";
import { Wave } from "../ui/Wave";

/** At least so many a week, as Iversen 2021 recommends. */
const ENOUGH = 4;

const CHOICES: [Shown, string][] = [
  ["all", "Everything"],
  ["lift", "Lifting"],
  ["pool", "Pool"],
  ["cardio", "Cardio"],
];
/** By the level of `overview`. */
const NAMES = ["Nothing", "A little", "Some", "A lot"] as const;
const PAINTS = [undefined, "little", "some", "lot"] as const;

function ofGoal(sets: number, goal: number): "main" | "ok" | "low" {
  if (sets >= goal) return "main";
  return sets >= ENOUGH ? "ok" : "low";
}

/** `pace` is the steady one in the pool, and `null` when Progress is about lifting alone. */
export function ProgressMuscles({
  week,
  pace,
  goal,
  watched,
  onGoal,
}: {
  week: Week;
  pace: number | null;
  goal: number;
  watched: readonly Muscle[];
  onGoal: (goal: number) => void;
}) {
  const { colors } = useTheme();
  const navigation = useNavigation<BottomTabNavigationProp<LiftingTabParamList>>();
  const open = useCallback(
    (muscle: Muscle) => navigation.navigate("Exercises", { muscle }),
    [navigation],
  );
  const [chosen, setView] = useState<Shown>("all");
  const got = useMemo(() => setsPerMuscle(week.sets), [week]);
  const sports = useMemo(
    () => overview(got, pace === null ? {} : poolMinutes(week.swims, pace), week.cardio),
    [got, week, pace],
  );
  // With minutes of any kind the body shows levels, and with more than one sport there is a choice
  const both = pace !== null || week.cardio !== undefined;
  const there: Record<Shown, boolean> = {
    all: true,
    // Without cardio a swimmer keeps the choice of before
    lift: week.lifted || (week.cardio === undefined && pace !== null),
    pool: pace !== null,
    cardio: week.cardio !== undefined,
  };
  const choices = CHOICES.filter(([key]) => there[key]);
  const view = there[chosen] ? chosen : "all";
  // Cardio has no sets
  const onlyCardio = week.cardio !== undefined && !there.lift && !there.pool;
  const noSets = view === "cardio" || onlyCardio;
  const levels = useMemo<BodyLevels>(
    () =>
      Object.fromEntries(
        MUSCLES.flatMap((muscle) => {
          const count = got[muscle];
          const level = both
            ? PAINTS[levelIn(view, sports[muscle])]
            : count
              ? ofGoal(count, goal)
              : undefined;
          return level ? [[muscle, level]] : [];
        }),
      ),
    [both, view, sports, got, goal],
  );
  const swum = (muscle: Muscle): Level => sports[muscle].pool;
  // First in the order of the sets, so that equal ones keep their places for someone who only lifts
  const others = [...new Set([...(Object.keys(got) as Muscle[]), ...MUSCLES])].filter(
    (m) => (got[m] || swum(m)) && !TRACKED.includes(m),
  );
  const rows = [...TRACKED, ...others]
    .map((muscle) => [muscle, got[muscle] ?? 0] as const)
    .sort(([, a], [, b]) => b - a);
  // With none to watch, all count
  const counted = watched.length ? watched : TRACKED;
  const hit = counted.filter((muscle) => (got[muscle] ?? 0) >= ENOUGH).length;
  const waves = rows.some(([muscle]) => swum(muscle));
  const scale = [colors.body, colors.level1, colors.level2, colors.level3];
  const sub = [styles.sub, { color: colors.onNow2 }];
  return (
    <>
      <View style={[styles.stage, { backgroundColor: colors.now }]}>
        {!onlyCardio && (
          <>
            <Text style={[styles.hit, { color: colors.onNow }]}>
              {hit} of {counted.length}
            </Text>
            <Text style={sub}>
              muscles got {ENOUGH} {both ? "lifting sets" : "sets"} or more this week
            </Text>
          </>
        )}
        {choices.length > 2 && (
          <View style={styles.choices}>
            {choices.map(([key, name]) => (
              <Chip key={key} label={name} on={view === key} onPress={() => setView(key)} />
            ))}
          </View>
        )}
        <View style={styles.figure}>
          <BodyMap levels={levels} onPress={open} />
        </View>
        {/* The figure says its levels to a screen reader. */}
        <View importantForAccessibility="no-hide-descendants" style={styles.scale}>
          {both ? (
            scale.map((color, i) => (
              <View key={color} style={styles.step}>
                <View
                  testID={`level ${NAMES[i]}`}
                  style={[styles.key, { backgroundColor: color }]}
                />
                <Text style={sub}>{NAMES[i]}</Text>
              </View>
            ))
          ) : (
            <>
              <Text style={sub}>0</Text>
              {[colors.body, colors.bodyLow, colors.red, colors.redInk].map((color) => (
                <View key={color} style={[styles.key, { backgroundColor: color }]} />
              ))}
              <Text style={sub}>{goal}+ sets</Text>
            </>
          )}
        </View>
        {waves && !noSets && (
          <View style={styles.wave}>
            <Wave color={colors.onNow2} />
            <Text style={[...sub, styles.words]}>
              A wave means that you also used the muscle in the pool. That is a rough guess, so it
              never counts as sets.
            </Text>
          </View>
        )}
      </View>
      {!noSets && (
        <>
          <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
            Sets this week
          </Text>
          <View style={styles.goal}>
            <Stepper
              label="Weekly goal"
              value={String(goal)}
              unit="sets"
              onLess={goal > MIN_GOAL ? () => onGoal(goal - 1) : null}
              onMore={goal < MAX_GOAL ? () => onGoal(goal + 1) : null}
            />
          </View>
          <View style={styles.tiles}>
            {rows.map(([muscle, count]) => (
              <MuscleTile
                key={muscle}
                muscle={muscle}
                sets={count}
                goal={goal}
                pool={swum(muscle) ? NAMES[swum(muscle)] : undefined}
                onPress={open}
              />
            ))}
          </View>
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  stage: { padding: 16, borderRadius: 24 },
  hit: { fontFamily: FONT.bold, fontSize: SIZE.heading },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  figure: { marginTop: 14, marginBottom: 8 },
  scale: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 },
  step: { flexDirection: "row", alignItems: "center", gap: 4, marginRight: 8 },
  key: { width: 18, height: 12, borderRadius: 4 },
  wave: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 },
  words: { flex: 1 },
  heading: { marginTop: 24, marginBottom: 8, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  goal: { marginBottom: 12 },
  tiles: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 10 },
});
