/** The one button on Train that holds every way to start or add something. */
import { CommonActions, useIsFocused, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useEffectEvent, useState } from "react";
import { StyleSheet, View } from "react-native";
import { momentOf } from "../core/body";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { newUuid } from "../newUuid";
import { useServices } from "../services/types";
import { useTheme } from "../theme";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { CardioList } from "./CardioList";
import { ReadyRow } from "./ReadyRow";
import { SportTabs, useSport } from "./SportTabs";
import type { useStart } from "./TrainWorkout";

type Navigation = NativeStackNavigationProp<LiftingStackParamList>;
export const PLUS = 60;
const PLUS_GAP = 16;
/** So much room the list keeps at its end, and the button hides nothing of the last row. */
export const PLUS_ROOM = PLUS + 2 * PLUS_GAP;

export function StartPlus(p: {
  /** With swimming off there is no pool. */
  swimming: boolean;
  start: ReturnType<typeof useStart>["start"];
}) {
  const { colors } = useTheme();
  const { swims } = useServices();
  const { show } = useToast();
  const navigation = useNavigation<Navigation>();
  const focused = useIsFocused();
  const [open, setOpen] = useState(false);
  /** A new routine of cardio asks for its machine first. */
  const [machines, setMachines] = useState(false);
  const [sport, setSport] = useSport(p.swimming, undefined, open);
  // In a tab, the stack with the parameter is one up
  const stack = navigation.getParent<Navigation>() ?? navigation;

  /** The first exercise of an empty workout is back. */
  const take = useEffectEvent(() => {
    const tabs = stack.getState()?.routes.find((route) => route.name === "Tabs");
    const added = (tabs?.params as LiftingStackParamList["Tabs"])?.added;
    if (!tabs || !added) return;
    stack.dispatch({ ...CommonActions.setParams({ added: undefined }), source: tabs.key });
    const workout = { id: newUuid(), name: "Workout", folder: null, exercises: added };
    void p.start({ ...workout, sport: "lift" }, { isFirst: true });
  });
  useEffect(() => {
    if (focused) take();
  }, [focused]);

  const close = () => {
    setOpen(false);
    setMachines(false);
  };
  const startPool = async () => {
    try {
      const result = await swims.startEmpty(momentOf(new Date()).day);
      if (result.state === "started") navigation.navigate("Swim");
      else if (result.state === "running") show(`${result.name} is still running.`);
    } catch (error) {
      addLog(`[Lifting] Could not start the pool training: ${error}`, "ERROR");
      show("The workout couldn’t be started. Try again.");
    }
  };
  const startEmpty = () => {
    close();
    if (sport === "Pool") void startPool();
    else if (sport === "Cardio") navigation.navigate("Cardio", { empty: true });
    else navigation.navigate("ChooseExercise", { returnTo: "Tabs", one: true });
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
          onPress={() => setOpen(true)}
          style={{ ...styles.plus, backgroundColor: colors.goal }}
        >
          <Icon name="plus" size={30} color={colors.onGoal} />
        </Press>
      </View>
      <Sheet title="Start or add" open={open && !machines} onClose={close}>
        <SportTabs swimming={p.swimming} sport={sport} onChoose={setSport} />
        <ReadyRow icon="timer" name="Start an empty workout" onPress={startEmpty} />
        <ReadyRow icon="pencil" name="New empty routine" onPress={newRoutine} />
        <ReadyRow
          icon="folder"
          name="Ready-made routines"
          onPress={() => {
            close();
            navigation.navigate("Ready", { tab: sport });
          }}
        />
      </Sheet>
      <Sheet
        title="New cardio routine"
        open={open && machines}
        onClose={close}
        onBack={() => setMachines(false)}
      >
        <CardioList
          onChoose={(machine) => {
            close();
            navigation.navigate("CardioRoutine", { machine });
          }}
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
