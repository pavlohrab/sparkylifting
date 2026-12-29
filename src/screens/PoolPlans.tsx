/** The ready-made pool routines of a sport, as New routine and Something else today list them. */
import { Fragment, type ReactNode, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { momentOf } from "../core/body";
import { PARTS } from "../core/poolParts";
import { NEEDS } from "../core/poolPlace";
import { type PoolPlan, READY, readyRoutine, waitText } from "../core/poolReady";
import type { PoolRoutine } from "../core/routineTypes";
import { doseText } from "../core/swim";
import { placesOf, type SwimRow, swum } from "../core/swimNow";
import { addLog } from "../log";
import { newUuid } from "../newUuid";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Chip } from "../ui/Chip";
import { Icon, type IconName } from "../ui/Icon";
import { Press } from "../ui/Press";
import { useToast } from "../ui/Toast";
import { Figure } from "./PoolPartRow";
import { drawingOf, hasLowHands, planOf, sizeText, SPORT_NAME } from "./poolWords";
import { clock } from "./words";

export type PlanRow = {
  ready: PoolPlan;
  routine: PoolRoutine;
  /** How far and how long it is today, or why it waits. */
  line: string;
  wait: string;
  /** Whether you said how far you swim. */
  asked: boolean;
  rows: SwimRow[];
  lowHands: boolean;
  drawing: ReturnType<typeof drawingOf>;
};

/** `null` until they are read. `again` reads them again. */
export function usePoolPlans(sport: PoolRoutine["sport"] | null, again = 0): PlanRow[] | null {
  const { swims } = useServices();
  const [read, setRead] = useState<{ sport: string; rows: PlanRow[] } | null>(null);
  useEffect(() => {
    if (!sport) return;
    let gone = false;
    const today = momentOf(new Date()).day;
    const all = async () => {
      const [swimmer, { level }] = await Promise.all([swims.swimmer(today), swims.settings()]);
      const asked = level !== null;
      return Promise.all(
        READY.filter((each) => each.sport === sport).map(async (ready): Promise<PlanRow> => {
          const routine = readyRoutine(ready, swimmer.level, newUuid(), SPORT_NAME[sport]);
          const rows = await swims.show(planOf(routine.parts, ready.place), today);
          const wait = waitText(routine, swimmer.body, swimmer.comeback);
          const size = sizeText(rows, swimmer.pace);
          const needs = swum(rows).length ? ready.needs : "";
          const line = wait || (needs ? `${size.replace("about ", "")}. ${needs}` : size);
          const drawing = drawingOf(rows, swimmer, ready.place);
          const lowHands = hasLowHands(swimmer);
          return { ready, routine, line, wait, asked, rows, lowHands, drawing };
        }),
      );
    };
    all().then(
      (rows) => {
        if (!gone) setRead({ sport, rows });
      },
      (error: unknown) => {
        addLog(`[Lifting] Could not show the ready-made routines: ${error}`, "ERROR");
        // Without today's sizes none of them is offered
        if (!gone) setRead({ sport, rows: [] });
      },
    );
    return () => {
      gone = true;
    };
  }, [swims, sport, again]);
  return read && read.sport === sport ? read.rows : null;
}

/** Water polo has its plans for one person apart from those for the team. */
export function PoolPlanList(p: {
  sport: PoolRoutine["sport"];
  plans: PlanRow[];
  icon: (plan: PlanRow) => IconName;
  onPress: (plan: PlanRow) => void;
  /** What shows under a plan. */
  under?: (plan: PlanRow) => ReactNode;
}) {
  const { colors } = useTheme();
  const groups: [title: string, plans: PlanRow[]][] =
    p.sport === "swim"
      ? [["", p.plans]]
      : [
          ["Alone", p.plans.filter(({ ready }) => ready.place === "alone")],
          ["Team training", p.plans.filter(({ ready }) => ready.place === "team")],
        ];
  return (
    <View>
      {groups.map(([title, plans]) => (
        <Fragment key={title}>
          {title !== "" && plans.length > 0 && (
            <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
              {title}
            </Text>
          )}
          {plans.map((plan) => {
            const { ready, line, wait, drawing } = plan;
            return (
              <Fragment key={ready.id}>
                <Press
                  label={`${ready.name}, ${ready.text}, ${line}`}
                  onPress={() => p.onPress(plan)}
                  style={{ ...styles.row, borderColor: colors.line }}
                >
                  {drawing && <Figure {...drawing} moving={false} />}
                  <View style={styles.grow}>
                    <Text style={[styles.name, { color: colors.ink }]}>{ready.name}</Text>
                    <Text style={[styles.sub, { color: colors.ink2 }]}>{ready.text}</Text>
                    <Text style={[styles.sub, { color: wait ? colors.redInk : colors.ink2 }]}>
                      {line}
                    </Text>
                  </View>
                  <Icon name={p.icon(plan)} />
                </Press>
                {p.under?.(plan)}
              </Fragment>
            );
          })}
        </Fragment>
      ))}
    </View>
  );
}

/** Over the ready-made ones of swimming and of water polo, which are one Pool. */
export function Group({ name }: { name: string }) {
  const { colors } = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.group, { color: colors.ink }]}>
      {name}
    </Text>
  );
}

/** What is swum today, part by part. */
export function PlanParts({ plan }: { plan: PlanRow }) {
  const { colors } = useTheme();
  const { rows, lowHands, ready } = plan;
  return (
    <View>
      {rows.map(({ planned, now, name, loads }, i) => {
        if (!now) return null;
        const rest = now.restSeconds ? `, rest ${clock(now.restSeconds)}` : "";
        const was = PARTS[planned.part].name.toLowerCase();
        const why = loads.length ? `, which loads ${placesOf(loads)}` : "";
        return (
          <View key={i} style={[styles.row, { borderColor: colors.line }]}>
            <Figure
              part={now.part}
              lowHands={lowHands}
              alone={ready.place === "alone"}
              moving={false}
            />
            <View style={styles.grow}>
              <Text style={[styles.name, { color: colors.ink }]}>{name}</Text>
              <Text style={[styles.sub, { color: colors.ink2 }]}>{doseText(now) + rest}</Text>
              {now.part !== planned.part && (
                <Text style={[styles.sub, { color: colors.ink2 }]}>
                  {`In place of ${was}${why}.`}
                </Text>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** Whether there is a ball to say no to. */
export const needsBall = ({ place, parts }: PoolRoutine): boolean =>
  place !== "alone" && parts.some(({ part }) => NEEDS[part].includes("ball"));

/** No ball today: it holds until the day ends. `changed` reads the plans again. */
export function NoBall({ changed }: { changed: () => void }) {
  const { swims } = useServices();
  const { show } = useToast();
  const [on, setOn] = useState<boolean | null>(null);
  const today = momentOf(new Date()).day;
  useEffect(() => {
    swims.settings().then(
      ({ noBallOn }) => setOn(noBallOn === today),
      (error: unknown) => addLog(`[Lifting] Could not read No ball today: ${error}`, "ERROR"),
    );
  }, [swims, today]);
  const flip = async () => {
    try {
      await swims.set({ noBallOn: on ? null : today });
      setOn(!on);
      changed();
    } catch (error) {
      addLog(`[Lifting] Could not save No ball today: ${error}`, "ERROR");
      show("No ball today couldn’t be saved. Try again.");
    }
  };
  if (on === null) return null;
  return (
    <View style={styles.button}>
      <Chip label="No ball today" on={on} onPress={() => void flip()} />
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 72,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  heading: { marginTop: 18, fontFamily: FONT.semibold, fontSize: SIZE.h3 },
  group: { marginTop: 18, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  name: { fontFamily: FONT.semibold, fontSize: SIZE.h3 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  button: { flexDirection: "row", paddingVertical: 8 },
});
