import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import {
  type CompositeNavigationProp,
  type NavigationProp,
  type RouteProp,
  useNavigation,
  useRoute,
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
import { CATALOG, type CatalogExercise, type Muscle } from "../catalog/types";
import { asCatalog, type Filters, prepareSearch, search, searchOwn } from "../core/search";
import { addLog } from "../log";
import { isEmptyName } from "../services/exercisesTypes";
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
import { comparable, type Made, NewExerciseSheet } from "./NewExerciseSheet";
import { type Mine, useMine } from "./useMine";

type Navigation = CompositeNavigationProp<
  BottomTabNavigationProp<LiftingTabParamList, "Exercises">,
  NavigationProp<LiftingStackParamList>
>;

type Field = ComponentRef<typeof TextInput>;
/** Keep the functions the same between renders, so that only changed rows are drawn. */
type RowActions = {
  onPress: (exercise: CatalogExercise) => void;
  /** With it each row has a button of its own for the page, and `onPress` chooses. */
  onHowTo?: (exercise: CatalogExercise) => void;
  /** The ids of the marked rows. Leave it out when nothing can be marked. */
  marked?: ReadonlySet<string> | undefined;
  /** The ids of the exercises that are in the routine already. */
  has?: ReadonlySet<string>;
  favorites?: ReadonlySet<string>;
};

const NOTHING = "Nothing found.";
/** The number is said when it has stayed the same for this long. */
const SAY_AFTER = 700;
/** With fewer lines of text than this fit, only the field stays above the list. */
const ROOM = 500;

export function useCramped(): boolean {
  const { height, fontScale } = useWindowDimensions();
  return height / fontScale < ROOM;
}

/** The time is in the log of a build that is made with EXPO_PUBLIC_MEASURE=1. */
function measured<T>(what: string, run: () => T): T {
  const start = performance.now();
  const result = run();
  if (process.env.EXPO_PUBLIC_MEASURE)
    addLog(`[Lifting] ${what}: ${Math.round(performance.now() - start)} ms`, "INFO");
  return result;
}

function find(filters: Filters, own: CatalogExercise[]): CatalogExercise[] {
  const names = chosen(filters).map(({ label }) => label);
  const what = [`Search "${filters.q}"`, ...names].join(", ");
  return measured(what, () => [...searchOwn(own, filters), ...search(filters)]);
}

/**
 * `find` that keeps its last answer. A tap while the list is drawn makes React start that again,
 * and the search would run a second time.
 */
function findOnce(): typeof find {
  let last: { filters: Filters; own: CatalogExercise[]; found: CatalogExercise[] } | null = null;
  return (filters, own) => {
    if (last?.filters !== filters || last.own !== own)
      last = { filters, own, found: find(filters, own) };
    return last.found;
  };
}

export function Exercises() {
  const { colors } = useTheme();
  const navigation = useNavigation<Navigation>();
  const cramped = useCramped();
  const field = useRef<Field>(null);
  const muscle = useRoute<RouteProp<LiftingTabParamList, "Exercises">>().params?.muscle;
  // It is taken by now, and the same muscle can come again.
  useEffect(() => {
    if (muscle) navigation.setParams({ muscle: undefined });
  }, [muscle, navigation]);
  useEffect(
    () =>
      navigation.addListener("tabPress", () => {
        // The field is far from the thumb, and the open tab is near it.
        if (!navigation.isFocused()) return;
        bringKeyboard(field);
      }),
    [navigation],
  );
  const open = useCallback(
    ({ id }: CatalogExercise) => {
      Keyboard.dismiss();
      navigation.navigate("Exercise", { id });
    },
    [navigation],
  );
  const mine = useMine();
  const made = useCallback(({ id }: Made) => navigation.navigate("Exercise", { id }), [navigation]);
  return (
    <Screen>
      {/* A screen reader needs a header, also where the title has no room. */}
      {cramped && (
        <View
          accessible
          accessibilityRole="header"
          accessibilityLabel="Exercises"
          collapsable={false}
          style={styles.unseenHeader}
        />
      )}
      <ExerciseFinder
        field={field}
        muscle={muscle}
        mine={mine}
        onPress={open}
        onMade={made}
        title={
          // The tab has the name too, and here the title would stand below the field.
          !cramped && (
            <Text
              accessibilityRole="header"
              maxFontSizeMultiplier={1.5}
              style={[styles.title, { color: colors.ink }]}
            >
              Exercises
            </Text>
          )
        }
      />
    </Screen>
  );
}

/** The field, the filters and the list, for the tab and for choosing. */
export function ExerciseFinder({
  title,
  above = 12,
  field,
  mine,
  onMade,
  keepsFree,
  muscle,
  ...rows
}: RowActions & {
  title: ReactNode;
  /** The space over the title. */
  above?: number;
  field: RefObject<Field | null>;
  mine: Mine & { reload: () => Promise<void> };
  /** An exercise that was made here, or the one that has its name. */
  onMade: (made: Made) => void;
  /** The screen ends the list above the keyboard itself. */
  keepsFree?: boolean;
  /** When it comes, it takes the place of what was typed and picked. */
  muscle?: Muscle | undefined;
}) {
  const [typed, setTyped] = useState("");
  // What is typed is kept apart, so that a letter doesn't draw the chips again.
  const [picked, setPicked] = useState(NO_FILTERS);
  const filters = useMemo(() => ({ ...picked, q: typed }), [picked, typed]);
  const [sheet, setSheet] = useState<"muscle" | "filters" | null>(null);
  const [taken, setTaken] = useState<Muscle>();
  if (muscle !== taken) {
    setTaken(muscle);
    if (muscle) {
      setTyped("");
      setPicked({ ...NO_FILTERS, muscles: [muscle] });
    }
  }
  // A letter or a chip is drawn first, and the search follows.
  const late = useDeferredValue<Filters | null>(filters, null);
  // Without a word the search is quick, and old results would stand under the empty field.
  const wanted = late?.q && !typed ? filters : late;
  const [findKept] = useState(findOnce);
  const own = useMemo(() => mine.own.map(asCatalog), [mine.own]);
  const found = useMemo(() => wanted && findKept(wanted, own), [findKept, own, wanted]);
  const favorites = useMemo(() => new Set(mine.favorites), [mine.favorites]);
  const sorted = useMemo(
    () =>
      found && favorites.size
        ? [
            ...found.filter(({ id }) => favorites.has(id)),
            ...found.filter(({ id }) => !favorites.has(id)),
          ]
        : found,
    [favorites, found],
  );
  /** The name in the sheet for a new exercise. */
  const [making, setMaking] = useState<string | null>(null);
  const create = useCallback((name: string) => {
    Keyboard.dismiss();
    setMaking(name.trim());
  }, []);
  const names = useMemo(
    () => new Set([...CATALOG, ...mine.own].map(({ name }) => comparable(name))),
    [mine.own],
  );
  /** Only the filters hide what the word finds, so there is nothing to create. */
  const isHidden =
    !!wanted && found?.length === 0 && find({ ...NO_FILTERS, q: wanted.q }, own).length > 0;
  /** What was typed, when no exercise has exactly that name. */
  const fresh =
    wanted && !isHidden && !isEmptyName(wanted.q) && !names.has(comparable(wanted.q))
      ? wanted.q.trim()
      : null;
  async function made(exercise: Made) {
    await mine.reload();
    setMaking(null);
    // The list shows it when the person is back.
    setTyped(exercise.name);
    setPicked(NO_FILTERS);
    onMade(exercise);
  }

  useEffect(() => measured("Index", prepareSearch), []);
  useSay(found && (found.length ? counted(found.length) : NOTHING));

  const clear = useCallback(() => setPicked(NO_FILTERS), []);

  const cramped = useCramped();
  // It follows the search, so that the first letter changes the chips and the results at once.
  const quick = !wanted?.q;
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
        style={[styles.chips, cramped && styles.inList]}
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
          {title && <View style={styles.inList}>{title}</View>}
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
    shown: wanted ?? filters,
  };
  return (
    <View style={[styles.screen, { paddingTop: cramped ? 12 : above }]}>
      {!cramped && title}
      <SearchField ref={field} value={typed} onChange={setTyped} />
      {!cramped && chips}
      {sorted && found && wanted && (
        <Results
          found={sorted}
          searched={found}
          favorites={favorites}
          fresh={fresh}
          onCreate={create}
          typed={wanted.q}
          filtered={chosen(wanted).length > 0}
          onClear={clear}
          top={top}
          keepsFree={keepsFree}
          {...rows}
        />
      )}
      <MuscleSheet {...sheetProps} open={sheet === "muscle"} />
      <FilterSheet {...sheetProps} open={sheet === "filters"} />
      <NewExerciseSheet name={making} onClose={() => setMaking(null)} onMade={made} />
    </View>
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

/**
 * Back closes the keyboard and stays in the field, and focus alone then does nothing. With the
 * keyboard up, leaving the field would make it go and come.
 */
function bringKeyboard(field: RefObject<Field | null>) {
  if (!Keyboard.isVisible()) field.current?.blur();
  field.current?.focus();
}

function SearchField({
  ref,
  value,
  onChange,
}: {
  ref: RefObject<Field | null>;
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

type ResultsProps = RowActions & {
  found: CatalogExercise[];
  typed: string;
  filtered: boolean;
  onClear: () => void;
  /** `found` before the favorites came first. A new one scrolls to the top. */
  searched: CatalogExercise[];
  /** A name that can be made. */
  fresh: string | null;
  onCreate: (name: string) => void;
  /** What scrolls away with the list. */
  top: ReactNode;
  keepsFree: boolean | undefined;
};

const Results = memo(function Results(p: ResultsProps) {
  const { found, searched, typed, onPress, onHowTo, marked, has, favorites } = p;
  const { colors } = useTheme();
  const keyboard = useKeyboard();
  const list = useRef<FlatList<CatalogExercise>>(null);
  useLayoutEffect(() => {
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [searched]);
  const row = useCallback(
    ({ item }: { item: CatalogExercise }) => (
      <ExerciseRow
        exercise={item}
        typed={typed}
        onPress={onPress}
        onHowTo={onHowTo}
        marked={marked?.has(item.id)}
        inRoutine={has?.has(item.id)}
        favorite={favorites?.has(item.id)}
      />
    ),
    [favorites, has, marked, onHowTo, onPress, typed],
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
      contentContainerStyle={[
        styles.listInside,
        { paddingBottom: 24 + (p.keepsFree ? 0 : keyboard) },
      ]}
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
      ListFooterComponent={
        p.fresh === null ? undefined : (
          <View style={styles.nothing}>
            <Button
              kind="soft"
              label={`Create “${p.fresh}”`}
              onPress={() => p.onCreate(p.fresh!)}
            />
          </View>
        )
      }
    />
  );
});

const styles = StyleSheet.create({
  screen: { flex: 1 },
  title: {
    marginBottom: 8,
    paddingHorizontal: SIZE.gutter,
    fontFamily: FONT.bold,
    fontSize: SIZE.title,
    letterSpacing: -1,
  },
  // A screen reader skips a view without a size.
  unseenHeader: { position: "absolute", width: 1, height: 1 },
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
  inList: { marginHorizontal: -SIZE.gutter },
  // Centered, or one chip with two lines makes all of them as high.
  chipsInside: {
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: SIZE.gutter,
  },
  list: { flex: 1 },
  listInside: { paddingHorizontal: SIZE.gutter },
  count: { marginVertical: 4, fontFamily: FONT.medium, fontSize: SIZE.small },
  nothing: { alignItems: "flex-start", gap: 14, paddingTop: 14 },
  nothingText: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
});
