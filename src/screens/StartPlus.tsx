/** The one button on Train that holds every way to start or add something. */
import { CommonActions, useIsFocused, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useEffectEvent, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { LiftingStackParamList } from "../navigation";
import { newUuid } from "../newUuid";
import { useTheme } from "../theme";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Sheet } from "../ui/Sheet";
import { useTaps } from "./ChangeSheets";
import { CardioList } from "./CardioList";
import { ReadyRow } from "./ReadyRow";
import { SportTabs, useSport } from "./SportTabs";
import type { useStart } from "./TrainWorkout";

type Navigation = NativeStackNavigationProp<LiftingStackParamList>;
const PLUS = 60;
const PLUS_GAP = 16;
/** A message with Undo shows above the button, or a tap meant for one would hit the other. */
export const PLUS_TOP = PLUS + PLUS_GAP;
/** So much room the list keeps at its end, and the button hides nothing of the last row. */
export const PLUS_ROOM = PLUS + 2 * PLUS_GAP;

export function StartPlus(p: {
  /** With swimming off there is no pool. */
  swimming: boolean;
  start: ReturnType<typeof useStart>["start"];
  startPool: () => Promise<void>;
  whenFree: ReturnType<typeof useStart>["whenFree"];
}) {
  const { colors } = useTheme();
  const navigation = useNavigation<Navigation>();
  const focused = useIsFocused();
  const [open, setOpen] = useState(false);
  /** A new routine of cardio asks for its machine first. */
  const [machines, setMachines] = useState(false);
  const [sport, setSport] = useSport(p.swimming, undefined, open);
  // In a tab, the stack with the parameter is one up
  const stack = navigation.getParent<Navigation>() ?? navigation;

  /** The running workout that the empty one may replace. */
  const [instead, setInstead] = useState<string>();
  /** The first exercise of an empty workout is back. */
  const take = useEffectEvent(() => {
    const tabs = stack.getState()?.routes.find((route) => route.name === "Tabs");
    const added = (tabs?.params as LiftingStackParamList["Tabs"])?.added;
    if (!tabs || !added) return;
    stack.dispatch({ ...CommonActions.setParams({ added: undefined }), source: tabs.key });
    const workout = { id: newUuid(), name: "Workout", folder: null, exercises: added };
    void p.start({ ...workout, sport: "lift" }, { isFirst: true, instead });
  });
  useEffect(() => {
    if (focused) take();
  }, [focused]);

  // What opens or goes under the finger takes no second quick tap
  const { wait, isTooSoon } = useTaps();
  const tap = (then: () => void) => () => {
    if (isTooSoon()) return;
    wait();
    then();
  };
  const close = () => {
    setOpen(false);
    setMachines(false);
  };
  const startEmpty = () => {
    close();
    // It starts at once, and asks by itself
    if (sport === "Pool") return void p.startPool();
    // Asked before anything is chosen
    void p.whenFree(sport, (name) => {
      setInstead(name);
      if (sport === "Cardio") navigation.navigate("Cardio", { empty: true, instead: name });
      else navigation.navigate("ChooseExercise", { returnTo: "Tabs", one: true });
    });
  };
  const newRoutine = () => {
    if (sport === "Cardio") return setMachines(true);
    close();
    // Its parts will say whether it is water polo
    if (sport === "Pool") navigation.navigate("PoolRoutine", { sport: "swim" });
    else navigation.navigate("Builder");
  };

  return (
    <>
      <View style={styles.place} pointerEvents="box-none">
        <Press
          label="Start or add"
          onPress={tap(() => setOpen(true))}
          style={{ ...styles.plus, backgroundColor: colors.goal }}
        >
          <Icon name="plus" size={30} color={colors.onGoal} />
        </Press>
      </View>
      <Sheet title="Start or add" open={open && !machines} onClose={tap(close)}>
        <SportTabs swimming={p.swimming} sport={sport} onChoose={setSport} />
        <ReadyRow icon="timer" name="Start an empty workout" onPress={tap(startEmpty)} />
        <ReadyRow icon="pencil" name="New empty routine" onPress={tap(newRoutine)} />
        <ReadyRow
          icon="folder"
          name="Ready-made routines"
          onPress={tap(() => {
            close();
            navigation.navigate("Ready", { tab: sport });
          })}
        />
      </Sheet>
      <Sheet
        title="New cardio routine"
        open={open && machines}
        onClose={tap(close)}
        onBack={tap(() => setMachines(false))}
      >
        <CardioList
          onChoose={(machine) =>
            tap(() => {
              close();
              navigation.navigate("CardioRoutine", { machine });
            })()
          }
        />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  place: { position: "absolute", right: PLUS_GAP, bottom: PLUS_GAP },
  plus: {
    width: PLUS,
    height: PLUS,
    borderRadius: PLUS / 2,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
});
