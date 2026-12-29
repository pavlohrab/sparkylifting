/** The screen after a workout was saved, the same for every sport. */
import { StackActions } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { BackHandler, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Svg } from "react-native-svg";
import { muscles as cardioMinutes } from "../cardio/core/rules/muscles";
import { momentOf } from "../core/body";
import { sessionById } from "../cardio/core";
import {
  type SavedSummary,
  summaryOf,
  workedIn,
  workedInMinutes,
  type Worked,
} from "../core/saved";
import { addLog } from "../log";
import type { WorkoutRecord } from "../core/workoutTypes";
import { cardioMuscles } from "../services/cardioTired";
import type { LiftingStackParamList } from "../navigation";
import { sharePicture } from "../services/sharePicture";
import { useServices } from "../services/types";
import { FONT, SIZE, TOUCH_SLOP, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Foot, Screen } from "../ui/Screen";
import { useToast } from "../ui/Toast";
import { PICTURE, SavedPicture } from "./SavedPicture";
import { SwimLines } from "./SwimSheetParts";
import { upNext } from "./upNext";

const failed = (what: string, error: unknown) =>
  addLog(`[Lifting] Could not ${what}: ${error}`, "ERROR");

export function Saved({
  navigation,
  route,
}: NativeStackScreenProps<LiftingStackParamList, "Saved">) {
  const services = useServices();
  const { workout, history, exercises, cardio } = services;
  const { colors } = useTheme();
  const { show } = useToast();
  // Cardio hands over its own summary
  const given = route.params?.summary;
  const isCardio = given?.sport === "cardio";
  const [sessionId] = useState(() => given?.sessionId ?? workout.saved()?.sessionId);
  const [summary, setSummary] = useState<SavedSummary | "failed" | null>(given ?? null);
  const [next, setNext] = useState("");
  const [swim, setSwim] = useState<WorkoutRecord | null>(null);
  const [muscles, setMuscles] = useState<Worked>({});
  const [tries, setTries] = useState(0);
  const picture = useRef<Svg>(null);
  const isSharing = useRef(false);
  /** Never back to the workout, which is under this screen. */
  const leave = () => navigation.dispatch(StackActions.popTo("Tabs", { screen: "Train" }));
  const onBack = useEffectEvent(() => {
    leave();
    return true;
  });
  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => onBack());
    return () => back.remove();
  }, []);

  // It is kept only while the app runs
  const giveUp = useEffectEvent(() => {
    if (!sessionId) leave();
  });
  useEffect(() => giveUp(), []);

  useEffect(() => {
    if (!sessionId || given) return;
    history.workout(sessionId).then(
      (record) => {
        const show = (pace: number | null) =>
          setSummary(record ? summaryOf(record, "", pace) : "failed");
        if (record && record.sport !== "lift") setSwim(record);
        // The pace makes the meters of what was swum by time
        if (!record || record.sport === "lift") show(null);
        else
          void services.swims.settings().then(
            ({ pace }) => show(pace),
            () => show(null),
          );
        // After the workout, so that the muscles can't hold it back
        if (record) {
          workedIn(record, exercises.muscles).then(setMuscles, (error: unknown) =>
            failed("read the muscles of the workout", error),
          );
        }
      },
      (error: unknown) => {
        failed("read the saved workout", error);
        setSummary("failed");
      },
    );
  }, [sessionId, given, history, exercises, services.swims, tries]);

  useEffect(() => {
    if (!sessionId || !isCardio) return;
    cardio.get(sessionId).then(
      (entry) => entry && setMuscles(workedInMinutes(cardioMinutes(entry, cardioMuscles))),
      (error: unknown) => failed("read the muscles of the workout", error),
    );
  }, [sessionId, isCardio, cardio]);

  // On its own, so that the plan can't hold back the workout
  useEffect(() => {
    // After cardio it is the next workout of its plan, or nothing
    const found = isCardio
      ? services.cardio
          .plan(momentOf(new Date()).day)
          .then((plan) =>
            plan?.next && !plan.over ? `${sessionById(plan.next).name} is next` : "",
          )
      : upNext(services, momentOf(new Date()).day).then((up) => up?.next?.title ?? "");
    found.then(setNext, (error: unknown) => failed("read what comes next", error));
  }, [services, isCardio]);

  const share = async () => {
    if (isSharing.current || !picture.current) return;
    isSharing.current = true;
    try {
      await sharePicture(picture.current, PICTURE.width, PICTURE.height);
    } catch (error) {
      failed("share the picture", error);
      show("The picture couldn’t be shared. Try again.");
    } finally {
      isSharing.current = false;
    }
  };

  if (!sessionId) return null;
  return (
    <Screen>
      <View style={styles.bar}>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
          Saved
        </Text>
        <Press label="Close" onPress={leave} hitSlop={TOUCH_SLOP} style={styles.close}>
          <Icon name="x" />
        </Press>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {summary === "failed" ? (
          <>
            <Text style={[styles.text, { color: colors.redInk }]}>
              Your workout is saved, but it couldn’t be shown.
            </Text>
            <Button
              kind="soft"
              label="Try again"
              onPress={() => {
                setSummary(null);
                setTries(tries + 1);
              }}
            />
          </>
        ) : (
          summary && (
            <>
              <SavedPicture summary={{ ...summary, next }} muscles={muscles} svg={picture} />
            </>
          )
        )}
        {swim && summary && (
          <View>
            <SwimLines workout={swim} />
          </View>
        )}
        {next !== "" && <Text style={[styles.next, { color: colors.ink }]}>{next}</Text>}
      </ScrollView>
      <Foot space={16} style={[styles.footer, { borderColor: colors.line }]}>
        {summary && summary !== "failed" && (
          <Button kind="main" label="Share picture" onPress={() => void share()} />
        )}
        {/* Where Save workout was, so a second tap there does no harm */}
        <Button kind="soft" label="Done" onPress={leave} />
      </Foot>
    </Screen>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 60,
    paddingVertical: 8,
    paddingHorizontal: SIZE.gutter,
  },
  title: { flex: 1, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  close: { width: SIZE.touch, height: SIZE.touch, alignItems: "center", justifyContent: "center" },
  content: { gap: 12, paddingHorizontal: SIZE.gutter, paddingBottom: 16 },
  next: { textAlign: "center", fontFamily: FONT.bold, fontSize: SIZE.text },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  footer: { gap: 10, borderTopWidth: 1, paddingTop: 10, paddingHorizontal: SIZE.gutter },
});
