/** A file of Hevy: what it has is shown first, then saved with one button. */
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { HevyWorkout } from "../core/hevyCsv";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import type { HevyPreview } from "../services/hevyTypes";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { BackBar } from "../ui/BackBar";
import { Button } from "../ui/Button";
import { Screen } from "../ui/Screen";
import { SwitchRow } from "../ui/SwitchRow";
import { useToast } from "../ui/Toast";
import { dayText } from "./pastWords";
import { counted } from "./words";

const HOW = "In Hevy, open Settings, Export & Import Data, Export Workouts.";

const NOT_READ = "Your history on the server couldn't be read. Check the connection and try again.";

export function ImportHevy() {
  const { hevy } = useServices();
  const { show } = useToast();
  const { colors } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList>>();
  const insets = useSafeAreaInsets();
  const [preview, setPreview] = useState<HevyPreview | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** The routines whose switch isn't as it came. */
  const [flipped, setFlipped] = useState<string[]>([]);
  /** A file that waits for the server's history. */
  const [waiting, setWaiting] = useState<{ file: HevyWorkout[]; failed: boolean } | null>(null);
  const busy = useRef(false);
  /** What goes on now, as the button says it. */
  const [doing, setDoing] = useState<"Reading the file…" | "Importing…" | null>(null);

  const failed = useCallback(
    (said: string, error: unknown) => {
      addLog(`[Lifting] ${said} ${error}`, "ERROR");
      show(said);
    },
    [show],
  );

  /** The server's history first, so that nothing it has is brought in again. */
  const compare = useCallback(
    async (file: HevyWorkout[]) => {
      setWaiting({ file, failed: false });
      if (!(await hevy.ready())) return setWaiting({ file, failed: true });
      setPreview(await hevy.look(file));
      setWaiting(null);
    },
    [hevy],
  );

  const again = async () => {
    if (busy.current || !waiting) return;
    busy.current = true;
    try {
      await compare(waiting.file);
    } catch (error) {
      setWaiting(null);
      failed("The file couldn't be opened. Try again.", error);
    } finally {
      busy.current = false;
    }
  };

  const pick = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setDoing("Reading the file…");
    try {
      const picked = await hevy.pick();
      if (!picked) return;
      setProblem("problem" in picked ? picked.problem : null);
      setPreview(null);
      setFlipped([]);
      if ("workouts" in picked) await compare(picked.workouts);
    } catch (error) {
      setWaiting(null);
      failed("The file couldn't be opened. Try again.", error);
    } finally {
      busy.current = false;
      setDoing(null);
    }
  }, [hevy, failed, compare]);

  // The list of files opens with the page
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    void pick();
  }, [pick]);

  const isOn = ({ name, on }: HevyPreview["routines"][number]) => on !== flipped.includes(name);
  const flip = (name: string) =>
    setFlipped((now) =>
      now.includes(name) ? now.filter((each) => each !== name) : [...now, name],
    );

  const bring = async () => {
    if (busy.current || !preview) return;
    busy.current = true;
    setDoing("Importing…");
    try {
      const chosen = preview.routines.filter(isOn).map(({ name }) => name);
      const { undo } = await hevy.bring(preview, chosen);
      // After Back there is no page left to close
      if (navigation.isFocused()) navigation.goBack();
      const said = preview.workouts.length
        ? `${counted(preview.workouts.length, "workout")} imported.`
        : `${counted(chosen.length, "routine")} added.`;
      show(said, {
        undo: () =>
          void undo().catch((error: unknown) =>
            failed("The import couldn't be taken back.", error),
          ),
      });
    } catch (error) {
      busy.current = false;
      setDoing(null);
      failed("The workouts couldn't be saved. Try again.", error);
    }
  };

  const words = (text: string, color: "ink" | "ink2" | "redInk" = "ink") => (
    <Text style={[styles.text, { color: colors[color] }]}>{text}</Text>
  );
  const heading = (text: string) => (
    <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
      {text}
    </Text>
  );
  const count = preview?.workouts.length ?? 0;
  // With all workouts here, the routines of the file can still be wanted
  const routines = preview?.routines.filter(isOn).length ?? 0;

  return (
    <Screen>
      <BackBar title="Import from Hevy" onBack={navigation.goBack} />
      <ScrollView contentContainerStyle={[styles.inside, { paddingBottom: 24 + insets.bottom }]}>
        {preview ? (
          <>
            {words(
              `${counted(preview.count, "workout")}, ${dayText(preview.from)} to ${dayText(preview.to)}`,
            )}
            {preview.here > 0 &&
              count > 0 &&
              words(`${preview.here} ${preview.here === 1 ? "is" : "are"} already here.`, "ink2")}
            {preview.unknown.length > 0 && (
              <>
                {heading("New exercises")}
                {preview.unknown.map(({ name, sets }) => (
                  <View key={name} style={[styles.row, { borderColor: colors.line }]}>
                    <Text style={[styles.text, styles.grow, { color: colors.ink }]}>{name}</Text>
                    {words(counted(sets, "set"), "ink2")}
                  </View>
                ))}
              </>
            )}
            {preview.routines.length > 0 && (
              <>
                {heading("Make routines")}
                {preview.routines.map((each) => (
                  <SwitchRow
                    key={each.name}
                    label={`${each.name}, ${counted(each.exercises, "exercise")}`}
                    on={isOn(each)}
                    onPress={() => flip(each.name)}
                  />
                ))}
              </>
            )}
          </>
        ) : waiting ? (
          waiting.failed ? (
            <>
              {words(NOT_READ, "redInk")}
              <Button kind="main" label="Try again" onPress={() => void again()} />
            </>
          ) : (
            words("Reading your history first.")
          )
        ) : (
          <>
            {problem && words(problem, "redInk")}
            {words(HOW)}
            <Button
              kind="main"
              label={doing ?? "Choose the file"}
              disabled={doing !== null}
              onPress={() => void pick()}
            />
          </>
        )}
      </ScrollView>
      {preview && (
        <View style={[styles.foot, { paddingBottom: 12 + insets.bottom }]}>
          {count === 0 && words("All of them are already here.")}
          {(count > 0 || routines > 0) && (
            <Button
              kind="main"
              label={
                doing ??
                (count > 0
                  ? `Import ${counted(count, "workout")}`
                  : `Add ${counted(routines, "routine")}`)
              }
              disabled={doing !== null}
              onPress={() => void bring()}
            />
          )}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  inside: { paddingHorizontal: SIZE.gutter, gap: 10 },
  grow: { flex: 1 },
  heading: { marginTop: 12, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 48,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  foot: { paddingHorizontal: SIZE.gutter, paddingTop: 12, gap: 10 },
});
