/** Your body today: sore and hurting muscles to mark, and the injuries. */
import { type RouteProp, useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, ScrollView, StyleSheet, Text, View } from "react-native";
import { MUSCLE_NAME } from "../catalog/labels";
import { type Muscle, MUSCLES } from "../catalog/types";
import { type Body, momentOf, musclesOf, partOf } from "../core/body";
import { AREA_OF } from "../core/bodyState";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { BackBar } from "../ui/BackBar";
import { BodyMap, NOT_ON_BODY, type SidedLevels } from "../ui/BodyMap";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Screen } from "../ui/Screen";
import { useToast } from "../ui/Toast";
import { bodyLevels } from "./bodyLevels";
import { InjurySheet } from "./InjurySheet";
import { capital, injuryName } from "./words";

type Kind = "sore" | "hurt";
const MODES: [Kind, string][] = [
  ["sore", "I am sore here"],
  ["hurt", "It hurts here"],
];
const MARKED: Record<Kind, string> = { sore: "sore", hurt: "hurts" };
const WHAT: [string, string][] = [
  ["Sore", "We don’t add weight for it. A hard day doesn’t count against you."],
  [
    "Hurts",
    "We leave out what trains it, make what it helps with lighter and stop reminding you about it. It stays until you say that it is gone.",
  ],
  [
    "Not rested yet",
    "We suggest another routine if one fits. If you train it anyway, we don’t add weight.",
  ],
  ["Injury", "The same for as long as it takes, in everything you train."],
];

type Read = { body: Body; today: string; unreadable: number } | "failed" | null;

export function YourBody() {
  const { colors } = useTheme();
  const navigation = useNavigation();
  const { body: service } = useServices();
  const { show } = useToast();
  const [read, setRead] = useState<Read>(null);
  const { params } = useRoute<RouteProp<LiftingStackParamList, "YourBody">>();
  const [mode, setMode] = useState<Kind>(params?.hurts ? "hurt" : "sore");
  const [open, setOpen] = useState(false);
  const turn = useRef(Promise.resolve());

  const refresh = useCallback(async () => {
    const today = momentOf(new Date()).day;
    try {
      const [body, unreadable] = await Promise.all([service.read(today), service.unreadable()]);
      setRead({ body, today, unreadable });
    } catch (error) {
      addLog(`[Lifting] Could not read the body: ${error}`, "ERROR");
      setRead("failed");
    }
  }, [service]);
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  // The screen can stay open over night, and a phone that wakes doesn't focus it again
  useEffect(() => {
    const change = AppState.addEventListener("change", (now) => {
      if (now === "active") void refresh();
    });
    return () => change.remove();
  }, [refresh]);

  /** One after another, so a second tap sees what the first one saved. */
  const save = useCallback(
    (work: () => Promise<void>) => {
      turn.current = turn.current.then(async () => {
        try {
          await work();
        } catch (error) {
          addLog(`[Lifting] Could not save the body: ${error}`, "ERROR");
          show("That couldn’t be saved. Try again.");
        }
        await refresh();
      });
      return turn.current;
    },
    [refresh, show],
  );

  const tap = (muscle: Muscle) =>
    void save(async () => {
      const now = momentOf(new Date());
      const { marks } = await service.read(now.day);
      const on = marks.some((mark) => mark.muscle === muscle && mark.kind === mode);
      const done = on
        ? await service.unmark([muscle], now)
        : await service.mark([muscle], mode, now);
      const what = on ? "mark removed" : `marked as ${mode === "sore" ? "sore" : "hurting"}`;
      show(`${MUSCLE_NAME[muscle]} ${what}.`, { undo: () => void save(() => done.undo()) });
    });

  return (
    <Screen>
      <BackBar title="Your body today" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.inside}>
        {read === "failed" && (
          <Text style={[styles.text, { color: colors.ink }]}>
            Your body couldn’t be read. Go back and try again.
          </Text>
        )}
        {read && read !== "failed" && (
          <>
            {read.unreadable > 0 && (
              <>
                <Text style={[styles.heading, { color: colors.redInk }]}>
                  Some marks or injuries couldn’t be read. Mark them again.
                </Text>
                <Button
                  kind="soft"
                  label="I marked them again"
                  onPress={() => void save(() => service.seenUnreadable())}
                />
              </>
            )}
            <View style={styles.chips}>
              {MODES.map(([kind, name]) => (
                <Chip key={kind} label={name} on={mode === kind} onPress={() => setMode(kind)} />
              ))}
            </View>
            <Text style={[styles.sub, { color: colors.ink2 }]}>
              Tap the body to mark it. Tap again to take it off.
            </Text>
            <Figure body={read.body} today={read.today} onPress={tap} />
            <Below body={read.body} onInjuries={() => setOpen(true)} />
            <InjurySheet
              open={open}
              onClose={() => setOpen(false)}
              injuries={read.body.injuries}
              save={save}
            />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

/** What healed, in words. One side only when the other one says something else. */
function healed({ left, right }: SidedLevels): string[] {
  const names = MUSCLES.flatMap((muscle) => {
    const [a, b] = [left[muscle] === "back", right[muscle] === "back"];
    if (a && b) return [partOf(muscle)];
    if (!a && !b) return [];
    return [injuryName({ area: AREA_OF[muscle], side: a ? "left" : "right" })];
  });
  return [...new Set(names)].map(
    (name) => `Your ${name} ${/^\w+s\b|s$/.test(name) ? "have" : "has"} just healed.`,
  );
}

function Figure(p: { body: Body; today: string; onPress: (muscle: Muscle) => void }) {
  const { colors } = useTheme();
  const sides = bodyLevels(p.body, p.today);
  const key: [string, string][] = [
    [colors.timer, "May not be rested"],
    [colors.actionSoft, "Sore"],
    [colors.red, "Hurts"],
  ];
  // The red of an injury hides a mark, so it gets a chip too
  const hidden = MUSCLES.filter(
    (muscle) =>
      !NOT_ON_BODY.includes(muscle) &&
      p.body.marks.some((mark) => mark.muscle === muscle) &&
      p.body.injuries.some(({ area }) => musclesOf(area).includes(muscle)),
  );
  return (
    <>
      <BodyMap sides={sides} onPress={p.onPress} />
      <View style={styles.chips}>
        {[...NOT_ON_BODY, ...hidden].map((muscle) => {
          const mark = p.body.marks.find((each) => each.muscle === muscle);
          const name = MUSCLE_NAME[muscle];
          return (
            <Chip
              key={muscle}
              label={mark ? `${name}: ${MARKED[mark.kind]}` : name}
              on={!!mark}
              onPress={() => p.onPress(muscle)}
            />
          );
        })}
      </View>
      <View style={styles.chips}>
        {key.map(([color, name]) => (
          <View key={name} style={styles.key}>
            <View style={[styles.swatch, { backgroundColor: color }]} />
            <Text style={[styles.sub, { color: colors.ink2 }]}>{name}</Text>
          </View>
        ))}
      </View>
      {healed(sides).map((line) => (
        <Text key={line} style={[styles.text, { color: colors.ink }]}>
          {line}
        </Text>
      ))}
    </>
  );
}

function Below({ body, onInjuries }: { body: Body; onInjuries: () => void }) {
  const { colors } = useTheme();
  const ink = { color: colors.ink };
  const ink2 = { color: colors.ink2 };
  const kinds = body.marks.map(({ kind }) => kind);
  const tired = new Map<string, { daysLeft: number; from: string }>();
  for (const muscle of MUSCLES) {
    const rest = body.tired[muscle];
    const known = tired.get(partOf(muscle));
    if (rest && !(known && known.daysLeft >= rest.daysLeft)) tired.set(partOf(muscle), rest);
  }
  const names = body.injuries.map(injuryName);
  const title = names.length
    ? capital([names.slice(0, -1).join(", "), names.at(-1)].filter(Boolean).join(" and "))
    : "Injury";
  const sub = names.length
    ? "We leave out what loads it."
    : "Something that needs weeks, not days.";
  return (
    <>
      {kinds.includes("hurt") ? (
        <Text style={[styles.text, ink]}>
          <Text style={styles.strong}>Leave out what hurts. </Text>
          <Text>
            If it hurts for more than a week or comes back, have it checked. Dark urine, or pain and
            weakness much worse than you expect, needs a doctor today.
          </Text>
        </Text>
      ) : (
        kinds.includes("sore") && (
          <Text style={[styles.text, ink]}>
            <Text style={styles.strong}>Sore is fine. </Text>
            Start light and see how it goes.
          </Text>
        )
      )}
      {[...tired].map(([part, { daysLeft, from }]) => (
        <View key={part} style={styles.row}>
          <View style={styles.grow}>
            <Text style={[styles.heading, ink]}>{capital(part)}</Text>
            <Text style={[styles.sub, ink2]}>
              Worked in {from}.{" "}
              {daysLeft > 1
                ? "Give them until the day after tomorrow, or go easy."
                : "They should be ready tomorrow."}
            </Text>
          </View>
        </View>
      ))}
      {tired.size === 0 && (
        <Text style={[styles.sub, ink2]}>Nothing worked hard in the last two days.</Text>
      )}
      <Press
        label={`${title}, ${sub}`}
        onPress={onInjuries}
        style={{ ...styles.row, borderColor: colors.line }}
      >
        <View style={styles.grow}>
          <Text style={[styles.heading, ink]}>{title}</Text>
          <Text style={[styles.sub, ink2]}>{sub}</Text>
        </View>
        <Icon name="chevron-right" />
      </Press>
      <Text accessibilityRole="header" style={[styles.heading, ink]}>
        What it changes
      </Text>
      {WHAT.map(([name, text]) => (
        <View key={name}>
          <Text style={[styles.strong, styles.text, ink]}>{name}</Text>
          <Text style={[styles.sub, ink2]}>{text}</Text>
        </View>
      ))}
      <Text style={[styles.sub, ink2]}>
        This is a rule of thumb. We count one day after a little work, two after a normal hard day
        and three after a lot, or when you couldn’t finish. People differ a lot, so how you feel
        counts more.
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  inside: { gap: 12, paddingHorizontal: SIZE.gutter, paddingBottom: 24 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  key: { flexDirection: "row", alignItems: "center", gap: 6 },
  swatch: { width: 18, height: 12, borderRadius: 4 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 64,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderColor: "transparent",
  },
  grow: { flex: 1 },
  heading: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
  strong: { fontFamily: FONT.bold },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
