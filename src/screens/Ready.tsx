/** The ready-made routines of lifting, the pool and cardio. */
import { type RouteProp, useNavigation, useRoute } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { PoolRoutine, Routine } from "../core/routineTypes";
import type { LiftingStackParamList } from "../navigation";
import { SIZE } from "../theme";
import { BackBar } from "../ui/BackBar";
import { Screen } from "../ui/Screen";
import { useToast } from "../ui/Toast";
import { CardioList } from "./CardioList";
import { ChooseMuscles } from "./ChooseMuscles";
import { ReadyPlanList } from "./Plans";
import { usePoolToday, useSwimming } from "./PoolToday";
import { ReadyRow } from "./ReadyRow";
import { SportTabs, useSport } from "./SportTabs";
import { StartSheets, useStart } from "./TrainWorkout";

export function Ready() {
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList>>();
  const { params } = useRoute<RouteProp<LiftingStackParamList, "Ready">>();
  const insets = useSafeAreaInsets();
  const { show } = useToast();
  const swimming = useSwimming(true);
  const [sport, setSport] = useSport(swimming, params?.tab);
  const [choosing, setChoosing] = useState(false);
  const starting = useStart();
  const start = (routine: Routine, note = "") => {
    if (note) show(note);
    void starting.start(routine);
  };
  const pool = usePoolToday(
    sport === "Pool",
    (routine) => start(routine),
    (routine: PoolRoutine) =>
      navigation.navigate("PoolRoutine", { sport: routine.sport, start: routine }),
  );
  return (
    <Screen>
      <BackBar title="Ready-made routines" onBack={navigation.goBack} />
      <View style={styles.tabs}>
        <SportTabs swimming={swimming} sport={sport} onChoose={setSport} />
      </View>
      <ScrollView contentContainerStyle={[styles.inside, { paddingBottom: 24 + insets.bottom }]}>
        {sport === "Lifting" && (
          <>
            <ReadyRow
              icon="person-standing"
              name="Choose muscles and time"
              onPress={() => setChoosing(true)}
            />
            <ReadyPlanList />
          </>
        )}
        {pool?.list}
        {sport === "Cardio" && (
          <CardioList onChoose={(machine) => navigation.navigate("Cardio", { machine })} />
        )}
      </ScrollView>
      {pool?.footer && (
        <View style={[styles.foot, { paddingBottom: 12 + insets.bottom }]}>{pool.footer}</View>
      )}
      <ChooseMuscles
        open={choosing}
        onClose={() => setChoosing(false)}
        onStart={start}
        onSave={(routine, note) =>
          navigation.navigate("Builder", { start: routine, ...(note && { note }) })
        }
      />
      <StartSheets starting={starting} onOther={() => {}} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabs: { paddingHorizontal: SIZE.gutter, paddingBottom: 8 },
  inside: { paddingHorizontal: SIZE.gutter },
  foot: { paddingHorizontal: SIZE.gutter, paddingTop: 12, gap: 8 },
});
