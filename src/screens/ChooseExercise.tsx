import { usePreventRemove } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import {
  type ComponentRef,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Keyboard, StyleSheet, type TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { CatalogExercise } from "../catalog/types";
import { routineExercise } from "../core/routineTypes";
import type { LiftingStackParamList } from "../navigation";
import { SIZE, useTheme } from "../theme";
import { BackBar } from "../ui/BackBar";
import { Button } from "../ui/Button";
import { Screen } from "../ui/Screen";
import { Sheet } from "../ui/Sheet";
import { useToastAbove } from "../ui/Toast";
import { useKeyboard } from "../ui/useKeyboard";
import { useTaps } from "./ChangeSheets";
import { counted } from "./ExerciseFilters";
import { ExerciseFinder, useCramped } from "./Exercises";
import { type Made, madeAsRow } from "./NewExerciseSheet";
import { useMine } from "./useMine";

/** The list of the tab, where a tap marks an exercise, or with `one` chooses it. */
export function ChooseExercise({
  route,
  navigation,
}: NativeStackScreenProps<LiftingStackParamList, "ChooseExercise">) {
  const { returnTo, one = false, has } = route.params;
  const cramped = useCramped();
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const mine = useMine();
  /** In the order of the taps. */
  const [marked, setMarked] = useState<readonly CatalogExercise[]>([]);
  /** Goes back without them. Set while it asks. */
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const adds = useRef(false);
  // It opens under the finger that gave up the running workout, and a second tap would start another
  const { wait, isTooSoon } = useTaps();
  useEffect(() => {
    if (returnTo === "Tabs") wait();
  }, [returnTo, wait]);
  const bring = useCallback(
    (chosen: readonly Made[]) => {
      // A second quick tap would add them again.
      if (!navigation.isFocused()) return;
      Keyboard.dismiss();
      adds.current = true;
      const added = chosen.map((exercise) =>
        routineExercise(mine.own.find(({ id }) => id === exercise.id) ?? exercise),
      );
      navigation.popTo(returnTo, { added }, { merge: true });
    },
    [mine.own, navigation, returnTo],
  );
  usePreventRemove(marked.length > 0, ({ data }) => {
    const go = () => navigation.dispatch(data.action);
    if (adds.current) return go();
    Keyboard.dismiss();
    setLeave(() => go);
  });
  const press = useCallback(
    (exercise: CatalogExercise) => {
      if (isTooSoon()) return;
      if (one) return bring([exercise]);
      // Little fits, so the count and Add show only without the keyboard.
      if (cramped) Keyboard.dismiss();
      setMarked((old) => {
        const others = old.filter(({ id }) => id !== exercise.id);
        return others.length < old.length ? others : [...old, exercise];
      });
    },
    [bring, cramped, isTooSoon, one],
  );
  const made = useCallback(
    (exercise: Made) => {
      // Making one with the name of one that is there gives that one.
      if (has?.includes(exercise.id)) return;
      if (one) return bring([exercise]);
      setMarked((old) =>
        old.some(({ id }) => id === exercise.id) ? old : [...old, madeAsRow(exercise)],
      );
    },
    [bring, has, one],
  );
  const howTo = useCallback(
    ({ id }: CatalogExercise) => {
      // With `one` a tap on the row may have gone back already.
      if (!navigation.isFocused()) return;
      Keyboard.dismiss();
      navigation.navigate("Exercise", { id });
    },
    [navigation],
  );
  const ids = useMemo(() => new Set(marked.map(({ id }) => id)), [marked]);
  const inRoutine = useMemo(() => new Set(has), [has]);
  return (
    <Screen>
      <ExerciseFinder
        title={
          <BackBar
            title={one ? "Choose an exercise" : "Add exercises"}
            icon="x"
            onBack={navigation.goBack}
          />
        }
        above={0}
        field={field}
        mine={mine}
        onMade={made}
        onPress={press}
        onHowTo={howTo}
        marked={one ? undefined : ids}
        has={inRoutine}
        keepsFree
      />
      <Foot>
        {!one && (
          <Button
            kind="main"
            label={marked.length ? `Add ${counted(marked.length)}` : "Add"}
            disabled={!marked.length}
            onPress={() => bring(marked)}
          />
        )}
      </Foot>
      <Sheet
        title="Leave without adding?"
        open={leave !== null}
        onClose={() => setLeave(null)}
        footer={
          <>
            <Button kind="soft" label="Keep choosing" onPress={() => setLeave(null)} />
            <Button
              kind="danger"
              label="Leave"
              onPress={() => navigation.isFocused() && leave?.()}
            />
          </>
        }
      >
        {null}
      </Sheet>
    </Screen>
  );
}

/**
 * Ends above the keyboard, or above the bar of the phone. When little fits, the button waits until
 * the keyboard is gone, or no result would be seen while typing.
 */
function Foot({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const keyboard = useKeyboard();
  const cramped = useCramped();
  const [height, setHeight] = useState(0);
  useToastAbove(height);
  return (
    <View
      testID="foot"
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
      style={{ paddingBottom: keyboard || bottom }}
    >
      {children && !(cramped && keyboard) && (
        <View style={[styles.button, { borderColor: colors.line }]}>{children}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    paddingTop: 10,
    paddingBottom: 16,
    paddingHorizontal: SIZE.gutter,
    borderTopWidth: 1,
  },
});
