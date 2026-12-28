/** Another workout for today, from Train. Nothing here changes a saved routine. */
import { CommonActions, useIsFocused, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useEffectEvent, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { SessionMachine } from "../cardio/core";
import { CARDIO } from "../cardio/switch";
import { MUSCLE_NAME } from "../catalog/labels";
import { type Body, NO_BODY } from "../core/body";
import { today, type TodayArea } from "../core/build";
import { leftOut, outBecause } from "../core/dayPlan";
import { type Routine, routineExercise } from "../core/routineTypes";
import { routineMinutes, shorten } from "../core/shorten";
import type { LiftingStackParamList } from "../navigation";
import { newUuid } from "../newUuid";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { Press } from "../ui/Press";
import { Sheet } from "../ui/Sheet";
import { aboutMinutes } from "./Builder";
import { counted } from "./BuilderRow";
import { MACHINES } from "./cardioNames";
import type { LiftRoutine } from "./TrainRow";
import type { useStart } from "./TrainWorkout";
import { Choice } from "./NewRoutine";
import { usePoolToday, useSwimming } from "./PoolToday";
import { useBody } from "./useBody";

type Start = ReturnType<typeof useStart>["start"];
type Navigation = NativeStackNavigationProp<LiftingStackParamList>;

const AREAS: Record<TodayArea, string> = {
  whole: "Whole body",
  upper: "Upper body",
  lower: "Lower body",
  push: "Push",
  pull: "Pull",
};
const SPORTS = { Lift: null, Swim: "swim", "Water polo": "polo", Cardio: null } as const;
const MINUTES = [30, 45, 60];
const SHORT_MINUTES = [15, 20];
const MOST_SETS = 5;

const liftsOf = (name: string, exercises: LiftRoutine["exercises"]): Routine => ({
  ...{ id: newUuid(), name, folder: null, sport: "lift", exercises },
});

/** The two buttons under the routines, and what they open. */
export function TodayStarts(p: {
  open: boolean;
  setOpen: (open: boolean) => void;
  start: Start;
  onDay: () => void;
}) {
  const navigation = useNavigation<Navigation>();
  const focused = useIsFocused();
  // In a tab, the stack with the parameter is one up
  const stack = navigation.getParent<Navigation>() ?? navigation;

  /** The first exercise of an empty workout is back. */
  const take = useEffectEvent(() => {
    const tabs = stack.getState()?.routes.find((route) => route.name === "Tabs");
    const added = (tabs?.params as LiftingStackParamList["Tabs"])?.added;
    if (!tabs || !added) return;
    stack.dispatch({ ...CommonActions.setParams({ added: undefined }), source: tabs.key });
    void p.start(liftsOf("Workout", added), { isFirst: true });
  });
  useEffect(() => {
    if (focused) take();
  }, [focused]);

  return (
    <View style={styles.starts}>
      <Button kind="soft" label="Something else today" onPress={() => p.setOpen(true)} />
      <Button
        kind="soft"
        label="Start an empty workout"
        onPress={() => navigation.navigate("ChooseExercise", { returnTo: "Tabs", one: true })}
      />
      <TodaySheet
        open={p.open}
        onClose={() => p.setOpen(false)}
        start={p.start}
        onDay={p.onDay}
        onSave={(start) => navigation.navigate("Builder", { start })}
        onCardio={(machine) => navigation.navigate("Cardio", { machine })}
      />
    </View>
  );
}

/** As many exercises as fit, and more sets when time is left. */
function chosen(area: TodayArea, minutes: number, onlyCompound: boolean, body: Body) {
  const list = today(area, minutes, onlyCompound, body).map(routineExercise);
  for (let pass = 0; pass < 2; pass++)
    for (const each of list) {
      each.sets++;
      if (each.sets > MOST_SETS || routineMinutes(list) > minutes) each.sets--;
    }
  return list;
}

function TodaySheet(p: {
  open: boolean;
  onClose: () => void;
  start: Start;
  onDay: () => void;
  onSave: (routine: Routine) => void;
  onCardio: (machine: SessionMachine) => void;
}) {
  const { colors } = useTheme();
  const body = useBody(p.open);
  const [area, setArea] = useState<TodayArea>("whole");
  const [minutes, setMinutes] = useState(45);
  const [only, setOnly] = useState(true);
  const swimming = useSwimming(p.open);
  const [tab, setTab] = useState<keyof typeof SPORTS>("Lift");
  const sport = p.open && swimming ? SPORTS[tab] : null;
  const isCardio = CARDIO && tab === "Cardio";
  const tabs = (Object.keys(SPORTS) as (keyof typeof SPORTS)[]).filter((name) =>
    name === "Cardio" ? CARDIO : name === "Lift" || swimming,
  );
  const pool = usePoolToday(
    sport,
    (routine) => {
      p.onClose();
      void p.start(routine);
    },
    p.onDay,
  );
  const list = p.open && body ? chosen(area, minutes, only, body) : [];
  // Without the body nothing is left out, so this is also what a routine gets
  const all = p.open && body ? chosen(area, minutes, only, NO_BODY) : [];
  const dropped = body && all.find((each) => leftOut(each, body));
  const why = dropped && outBecause(dropped, body);
  return (
    <Sheet
      title="Something else today"
      open={p.open}
      onClose={p.onClose}
      footer={
        isCardio ? undefined : pool ? (
          pool.footer
        ) : (
          <>
            <Button
              kind="soft"
              label="Save as routine"
              disabled={!all.length}
              onPress={() => {
                p.onClose();
                p.onSave(liftsOf(AREAS[area], all));
              }}
            />
            <Button
              kind="main"
              label="Start"
              disabled={!list.length}
              onPress={() => {
                p.onClose();
                void p.start(liftsOf(AREAS[area], list));
              }}
            />
          </>
        )
      }
    >
      {tabs.length > 1 && <Choice names={tabs} chosen={tab} onChoose={setTab} />}
      {isCardio ? (
        <CardioMachines
          onChoose={(machine) => {
            p.onClose();
            p.onCardio(machine);
          }}
        />
      ) : pool ? (
        pool.list
      ) : (
        <>
          <View style={styles.chips}>
            {(Object.keys(AREAS) as TodayArea[]).map((each) => (
              <Chip
                key={each}
                label={AREAS[each]}
                on={area === each}
                onPress={() => setArea(each)}
              />
            ))}
          </View>
          <View style={styles.chips}>
            {MINUTES.map((each) => (
              <Chip
                key={each}
                label={`${each} min`}
                on={minutes === each}
                onPress={() => setMinutes(each)}
              />
            ))}
            <Chip label="Only compound lifts" on={only} onPress={() => setOnly(!only)} />
          </View>
          {list.map((each) => (
            <View key={each.catalogId} style={[styles.row, { borderColor: colors.line }]}>
              <Text style={[styles.name, { color: colors.ink }]}>{each.name}</Text>
              <Text style={[styles.sub, { color: colors.ink2 }]}>
                {`${counted(each.sets, "set")}, ${(each.muscles?.main ?? [])
                  .map((muscle) => MUSCLE_NAME[muscle].toLowerCase())
                  .join(", ")}`}
              </Text>
            </View>
          ))}
          {why && (
            <Text style={[styles.note, { color: colors.ink2 }]}>
              {list.length
                ? `We left some out, because ${why}.`
                : `No exercise is left for today, because ${why}. Choose another part of the body.`}
            </Text>
          )}
          {list.length > 0 && (
            <Text style={[styles.note, { color: colors.ink2 }]}>{aboutMinutes(list)}</Text>
          )}
        </>
      )}
    </Sheet>
  );
}

function CardioMachines(p: { onChoose: (machine: SessionMachine) => void }) {
  const { colors } = useTheme();
  return (Object.keys(MACHINES) as SessionMachine[]).map((machine) => (
    <Press
      key={machine}
      label={MACHINES[machine].name}
      onPress={() => p.onChoose(machine)}
      style={{ ...styles.row, borderColor: colors.line }}
    >
      <Text style={[styles.name, { color: colors.ink }]}>{MACHINES[machine].name}</Text>
    </Press>
  ));
}

/** A shorter version of a routine, for today. */
export function ShortSheet(p: { routine: LiftRoutine | null; onClose: () => void; start: Start }) {
  const { colors } = useTheme();
  const body = useBody(p.routine !== null);
  const { routine, onClose, start } = p;
  // With all of it left out, the start says why
  const isAllOut = !!body && !!routine?.exercises.every((each) => leftOut(each, body));
  const tell = useEffectEvent((all: LiftRoutine) => {
    onClose();
    void start(all);
  });
  useEffect(() => {
    if (routine && isAllOut) tell(routine);
  }, [routine, isAllOut]);
  return (
    <Sheet title="How much time do you have?" open={routine !== null} onClose={onClose}>
      {routine &&
        body &&
        !isAllOut &&
        SHORT_MINUTES.map((minutes) => {
          const exercises = shorten(routine.exercises, minutes, body);
          const what = exercises
            .map((each) => `${each.name}, ${counted(each.sets, "set")}`)
            .join(". ");
          return (
            <Press
              key={minutes}
              label={`${minutes} minutes, ${what}`}
              onPress={() => {
                onClose();
                void start({ ...routine, exercises });
              }}
              style={{ ...styles.row, borderColor: colors.line }}
            >
              <Text style={[styles.name, { color: colors.ink }]}>{`${minutes} minutes`}</Text>
              <Text style={[styles.sub, { color: colors.ink2 }]}>{what}</Text>
            </Press>
          );
        })}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  starts: { marginTop: 24, gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingBottom: 8 },
  row: { minHeight: 56, justifyContent: "center", paddingVertical: 8, borderBottomWidth: 1 },
  name: { fontFamily: FONT.bold, fontSize: SIZE.h3 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  note: { fontFamily: FONT.medium, fontSize: SIZE.small, marginTop: 12 },
});
