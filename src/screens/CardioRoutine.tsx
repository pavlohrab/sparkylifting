/** A routine of cardio: the machine is chosen, here the workout. Saved like a swim routine. */
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { sessionById } from "../cardio/core";
import { openWorkouts } from "../cardio/screens/Machines";
import type { AnyRoutine, CardioRoutine as Kept } from "../core/routineTypes";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { newUuid } from "../newUuid";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Chip } from "../ui/Chip";
import { Screen } from "../ui/Screen";
import { BuilderFrame, Opening, type Opened, useEditor } from "./BuilderFrame";
import { MACHINES } from "./cardioNames";

type Props = NativeStackScreenProps<LiftingStackParamList, "CardioRoutine">;

const FOLDER = "Cardio";
const isCardio = (routine: AnyRoutine | null | undefined): routine is Kept =>
  routine?.sport === "cardio";

export function CardioRoutine(props: Props) {
  const { routineId, machine = "tread", workout = null } = props.route.params;
  const { cardioRoutines } = useServices();
  const empty = (): Kept => ({
    id: newUuid(),
    name: "",
    folder: FOLDER,
    sport: "cardio",
    machine,
    workout: null,
  });
  const named = workout ? sessionById(workout).name : MACHINES[machine].name;
  // The chosen machine is a start, like a ready-made swim: closing asks, and it is kept till then
  const chosen = () => ({ start: { ...empty(), workout, name: named } });
  return (
    <Screen>
      <Opening
        first={routineId === undefined ? chosen() : { routineId }}
        isOne={isCardio}
        empty={empty}
        onClose={props.navigation.goBack}
        routines={cardioRoutines}
      >
        {(opened) => <Editor {...props} opened={opened} />}
      </Opening>
    </Screen>
  );
}

function Editor({ navigation, opened }: Props & { opened: Opened<Kept> }) {
  const { cardio, cardioRoutines } = useServices();
  const editor = useEditor(navigation, opened, undefined, cardioRoutines);
  const { routine, isSaved, change } = editor;
  const { machine, workout } = routine;
  const { colors } = useTheme();
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    openWorkouts(cardio, machine).then(setIds, (error: unknown) =>
      addLog(`[Lifting] Could not read the workouts: ${error}`, "ERROR"),
    );
  }, [cardio, machine]);
  /** The name follows the workout, until the person has written one. */
  const nameOf = (id: string | null) => (id ? sessionById(id).name : MACHINES[machine].name);
  const choose = (next: string | null) => {
    const named = editor.now.current;
    const isOurs = named.name === nameOf(named.workout);
    change({ workout: next, ...(isOurs && { name: nameOf(next) }) });
  };
  return (
    <BuilderFrame
      editor={editor}
      title={`${isSaved ? "Edit" : "New"} cardio routine`}
      canSave
      folders={[FOLDER]}
    >
      <View style={styles.inside}>
        <Text style={[styles.text, { color: colors.ink }]}>{MACHINES[machine].name}</Text>
        {/* The line belongs to the chip above it, and not to the list below */}
        <View style={styles.suggested}>
          <View style={styles.chips}>
            <Chip label="Suggested workout" on={workout === null} onPress={() => choose(null)} />
          </View>
          <Text style={[styles.sub, { color: colors.ink2 }]}>Changes as you get better</Text>
        </View>
        <View style={styles.chips}>
          {ids.map((id) => (
            <Chip
              key={id}
              label={`${sessionById(id).name}, ${Math.round(sessionById(id).min)} min`}
              on={workout === id}
              onPress={() => choose(id)}
            />
          ))}
        </View>
      </View>
    </BuilderFrame>
  );
}

const styles = StyleSheet.create({
  inside: { gap: 16, marginTop: 12 },
  suggested: { gap: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  text: { fontFamily: FONT.bold, fontSize: SIZE.h3 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
