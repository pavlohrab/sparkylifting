import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import {
  type CompositeNavigationProp,
  type NavigationProp,
  useNavigation,
} from "@react-navigation/native";
import {
  type ComponentRef,
  memo,
  type ReactNode,
  type RefObject,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AccessibilityInfo,
  FlatList,
  Keyboard,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import type { CatalogExercise } from "../catalog/types";
import { type Filters, prepareSearch, search } from "../core/search";
import { addLog } from "../log";
import type { LiftingStackParamList, LiftingTabParamList } from "../navigation";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { ExerciseRow } from "../ui/ExerciseRow";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Screen } from "../ui/Screen";
import { useKeyboard } from "../ui/useKeyboard";
import { counted, FilterSheet, MuscleSheet } from "./ExerciseFilters";
import { chosen, NO_FILTERS, QUICK } from "./filterOptions";

type Navigation = CompositeNavigationProp<
  BottomTabNavigationProp<LiftingTabParamList>,
  NavigationProp<LiftingStackParamList>
>;

const NOTHING = "Nothing found.";
/** The number is said when it has stayed the same for this long. */
const SAY_AFTER = 700;
/** With fewer lines of text than this fit, only the field stays above the list. */
const ROOM = 500;

/** The time is in the log of a build that is made with EXPO_PUBLIC_MEASURE=1. */
function measured<T>(what: string, run: () => T): T {
  const start = performance.now();
  const result = run();
  if (process.env.EXPO_PUBLIC_MEASURE)
    addLog(`[Lifting] ${what}: ${Math.round(performance.now() - start)} ms`, "INFO");
  return result;
}

function find(filters: Filters): CatalogExercise[] {
  const names = chosen(filters).map(({ label }) => label);
  const what = [`Search "${filters.q}"`, ...names].join(", ");
  return measured(what, () => search(filters));
}

export function Exercises() {
  const { colors } = useTheme();
  const { height, fontScale } = useWindowDimensions();
  const navigation = useNavigation<Navigation>();
  const [typed, setTyped] = useState("");
  // What is typed is kept apart, so that a letter doesn't draw the chips again.
  const [picked, setPicked] = useState(NO_FILTERS);
  const filters = useMemo(() => ({ ...picked, q: typed }), [picked, typed]);
  const [sheet, setSheet] = useState<"muscle" | "filters" | null>(null);
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  // A letter or a chip is drawn first, and the search follows.
  const wanted = useDeferredValue<Filters | null>(filters, null);
  const found = useMemo(() => wanted && find(wanted), [wanted]);

  useEffect(() => measured("Index", prepareSearch), []);
  useEffect(
    () =>
      navigation.addListener("tabPress", () => {
        // The field is far from the thumb, and the open tab is near it.
        if (!navigation.isFocused()) return;
        bringKeyboard(field);
      }),
    [navigation],
  );
  useSay(found && (found.length ? counted(found.length) : NOTHING));

  const open = useCallback(
    ({ id }: CatalogExercise) => {
      Keyboard.dismiss();
      navigation.navigate("Exercise", { id });
    },
    [navigation],
  );
  const clear = useCallback(() => setPicked(NO_FILTERS), []);

  const cramped = height / fontScale < ROOM;
  // It follows the search, so that the first letter changes the chips and the results at once.
  const quick = !wanted?.q;
  const title = useMemo(
    () => (
      <Text
        accessibilityRole="header"
        maxFontSizeMultiplier={1.5}
        style={[styles.title, { color: colors.ink }]}
      >
        Exercises
      </Text>
    ),
    [colors],
  );
  const chips = useMemo(() => {
    const active = chosen(picked);
    const openSheet = (name: "muscle" | "filters") => {
      Keyboard.dismiss();
      setSheet(name);
    };
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={[styles.chips, cramped && styles.chipsInList]}
        contentContainerStyle={styles.chipsInside}
      >
        <Chip label="Muscle" icon="person-standing" onPress={() => openSheet("muscle")} />
        <Chip label="Filters" icon="sliders-horizontal" onPress={() => openSheet("filters")} />
        {active.map(({ label, without }) => (
          <Chip key={label} label={label} on removes onPress={() => setPicked(without)} />
        ))}
        {!active.length &&
          quick &&
          QUICK.map(({ label, toggle }) => (
            <Chip key={label} label={label} onPress={() => setPicked(toggle)} />
          ))}
      </ScrollView>
    );
  }, [cramped, picked, quick]);
  const top = useMemo(
    () =>
      cramped && (
        <>
          {title}
          {chips}
        </>
      ),
    [chips, cramped, title],
  );
  const sheetProps = {
    filters,
    onChange: setPicked,
    onClose: () => setSheet(null),
    count: found?.length ?? 0,
  };
  return (
    <Screen>
      <View style={[styles.screen, { paddingTop: 12 }]}>
        {!cramped && <View style={styles.head}>{title}</View>}
        <SearchField ref={field} value={typed} onChange={setTyped} />
        {!cramped && chips}
        {found && wanted && (
          <Results
            found={found}
            typed={wanted.q}
            filtered={chosen(wanted).length > 0}
            onOpen={open}
            onClear={clear}
            top={top}
          />
        )}
        <MuscleSheet {...sheetProps} open={sheet === "muscle"} />
        <FilterSheet {...sheetProps} open={sheet === "filters"} />
      </View>
    </Screen>
  );
}

/** Says a new text to a screen reader, and not the first one. */
function useSay(text: string | null) {
  const said = useRef<string | null>(null);
  useEffect(() => {
    if (text === null || text === said.current) return;
    if (said.current === null) {
      said.current = text;
      return;
    }
    const soon = setTimeout(() => {
      said.current = text;
      AccessibilityInfo.announceForAccessibility(text);
    }, SAY_AFTER);
    return () => clearTimeout(soon);
  }, [text]);
}

/** Back closes the keyboard and stays in the field, and focus alone then does nothing. */
function bringKeyboard(field: RefObject<ComponentRef<typeof TextInput> | null>) {
  field.current?.blur();
  field.current?.focus();
}

function SearchField({
  ref,
  value,
  onChange,
}: {
  ref: RefObject<ComponentRef<typeof TextInput> | null>;
  value: string;
  onChange: (text: string) => void;
}) {
  const { colors } = useTheme();
  const [active, setActive] = useState(false);
  return (
    <View
      style={[
        styles.field,
        { backgroundColor: colors.soft, borderColor: active ? colors.ink : colors.soft },
      ]}
    >
      <View style={styles.glass}>
        <Icon name="search" />
      </View>
      <TextInput
        ref={ref}
        value={value}
        onChangeText={onChange}
        accessibilityLabel="Search exercises"
        placeholder="Search"
        placeholderTextColor={colors.ink2}
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect={false}
        returnKeyType="search"
        onFocus={() => setActive(true)}
        onBlur={() => setActive(false)}
        style={[styles.input, { color: colors.ink }]}
      />
      {value !== "" && (
        <Press
          label="Clear search"
          onPress={() => {
            onChange("");
            bringKeyboard(ref);
          }}
          scale={0.88}
          style={styles.clear}
        >
          <Icon name="x" />
        </Press>
      )}
    </View>
  );
}

const Results = memo(function Results(p: {
  found: CatalogExercise[];
  typed: string;
  filtered: boolean;
  onOpen: (exercise: CatalogExercise) => void;
  onClear: () => void;
  /** What scrolls away with the list. */
  top: ReactNode;
}) {
  const { found, typed, onOpen } = p;
  const { colors } = useTheme();
  const keyboard = useKeyboard();
  const list = useRef<FlatList<CatalogExercise>>(null);
  useLayoutEffect(() => {
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [found]);
  const row = useCallback(
    ({ item }: { item: CatalogExercise }) => (
      <ExerciseRow exercise={item} typed={typed} onPress={onOpen} />
    ),
    [onOpen, typed],
  );
  return (
    <FlatList
      ref={list}
      data={found}
      keyExtractor={(exercise) => exercise.id}
      renderItem={row}
      initialNumToRender={10}
      windowSize={7}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      style={styles.list}
      contentContainerStyle={[styles.listInside, { paddingBottom: 24 + keyboard }]}
      ListHeaderComponent={
        <>
          {p.top}
          {found.length > 0 && (
            <Text style={[styles.count, { color: colors.ink2 }]}>{counted(found.length)}</Text>
          )}
        </>
      }
      ListEmptyComponent={
        <View style={styles.nothing}>
          <Text style={[styles.nothingText, { color: colors.ink }]}>{NOTHING}</Text>
          {p.filtered && <Button kind="soft" label="Clear filters" onPress={p.onClear} />}
        </View>
      }
    />
  );
});

const styles = StyleSheet.create({
  screen: { flex: 1 },
  head: { paddingHorizontal: SIZE.gutter },
  title: { marginBottom: 8, fontFamily: FONT.bold, fontSize: SIZE.title, letterSpacing: -1 },
  field: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: SIZE.gutter,
    borderWidth: 2,
    borderRadius: 26,
  },
  glass: { position: "absolute", left: 14, pointerEvents: "none" },
  input: {
    flex: 1,
    minHeight: 48,
    paddingVertical: 0,
    paddingLeft: 46,
    paddingRight: 8,
    fontFamily: FONT.medium,
    fontSize: SIZE.text,
  },
  clear: { width: SIZE.touch, height: SIZE.touch, alignItems: "center", justifyContent: "center" },
  chips: { flexGrow: 0, flexShrink: 0 },
  // In the list, which has a gutter of its own.
  chipsInList: { marginHorizontal: -SIZE.gutter },
  chipsInside: { gap: 8, paddingVertical: 10, paddingHorizontal: SIZE.gutter },
  list: { flex: 1 },
  listInside: { paddingHorizontal: SIZE.gutter },
  count: { marginVertical: 4, fontFamily: FONT.medium, fontSize: SIZE.small },
  nothing: { alignItems: "flex-start", gap: 14, paddingTop: 14 },
  nothingText: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
});
