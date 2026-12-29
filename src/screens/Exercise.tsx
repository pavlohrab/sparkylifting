import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Image } from "expo-image";
import { type ReactNode, useCallback, useDeferredValue, useEffect, useRef, useState } from "react";
import { AppState, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { equipmentOf, JOINT_PLAIN, MUSCLE_NAME } from "../catalog/labels";
import { animation, still } from "../catalog/media";
import { byId, type CatalogExercise, type Muscle } from "../catalog/types";
import type { Body } from "../core/body";
import { biomech } from "../core/biomech";
import { gearOf } from "../core/gear";
import { fitsBody } from "../core/liftRules";
import type { OwnExercise } from "../core/routineTypes";
import { asCatalog } from "../core/search";
import { similar } from "../core/similar";
import { ladder, variations } from "../core/variations";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { useServices } from "../services/types";
import { type ColorName, FONT, SIZE, useTheme, PAPER } from "../theme";
import { BackBar } from "../ui/BackBar";
import { type BodyLevels, BodyMap } from "../ui/BodyMap";
import { ExerciseRow } from "../ui/ExerciseRow";
import { Gear } from "../ui/Gear";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Screen } from "../ui/Screen";
import { Sheet } from "../ui/Sheet";
import { Tabs } from "../ui/Tabs";
import { useToast } from "../ui/Toast";
import { NewExerciseSheet } from "./NewExerciseSheet";
import { useBody } from "./useBody";
import { useMine } from "./useMine";

type Props = NativeStackScreenProps<LiftingStackParamList, "Exercise">;
type Open = (exercise: CatalogExercise) => void;

const TABS = ["How to", "Muscles"] as const;
/** Versions come first, and leave room for other movements. */
const VERSIONS = 4;
const ROWS = 8;
/** With larger text the name leaves the bar and scrolls with the page. */
const BAR_SCALE = 1.3;

export function Exercise({ route, navigation }: Props) {
  const { colors } = useTheme();
  const { id } = route.params;
  const known = byId(id);
  const mine = useMine();
  const { made, reload } = useOwn(known ? null : id);
  const exercise = known ?? (made && asCatalog(made));
  const large = useWindowDimensions().fontScale > BAR_SCALE;
  const [tab, setTab] = useState<(typeof TABS)[number]>("How to");
  // The page is drawn first, and the rows under it follow.
  const below = useDeferredValue(known ?? null, null);
  const body = useBody();
  // A page of its own for each, so that Back leads to the one before.
  const open = useCallback<Open>(
    (other) => navigation.isFocused() && navigation.push("Exercise", { id: other.id }),
    [navigation],
  );
  return (
    <Screen>
      <BackBar
        title={large ? "" : exercise?.name}
        onBack={navigation.goBack}
        right={
          exercise && (
            <View style={styles.right}>
              <Favorite key={id} id={id} favorites={mine.favorites} />
              {made && !made.deleted && (
                <Own exercise={made} onChanged={reload} onGone={navigation.goBack} />
              )}
            </View>
          )
        }
      />
      {exercise && (
        <ScrollView contentContainerStyle={styles.page}>
          {large && (
            <Text accessibilityRole="header" style={[styles.name, { color: colors.ink }]}>
              {exercise.name}
            </Text>
          )}
          {known && <Movement exercise={known} />}
          <Equipment exercise={exercise} />
          {known && <Tabs names={TABS} open={tab} onOpen={setTab} />}
          {known && tab === "How to" ? (
            <Steps steps={known.steps} />
          ) : (
            <Muscles exercise={exercise} own={!known} />
          )}
          {below && body && <Others exercise={below} body={body} onOpen={open} />}
        </ScrollView>
      )}
    </Screen>
  );
}

/** An own exercise, read again each time the page comes to the front. */
function useOwn(id: string | null) {
  const { exercises } = useServices();
  const [made, setMade] = useState<OwnExercise>();
  const reload = useCallback(() => {
    if (id === null) return;
    exercises.find(id).then(
      (found) => setMade(found ?? undefined),
      (error: unknown) => addLog(`[Lifting] Own exercise can't be read: ${String(error)}`, "ERROR"),
    );
  }, [exercises, id]);
  useFocusEffect(reload);
  return { made, reload };
}

/** The three dots of an own exercise, with Edit and Delete. */
function Own(p: { exercise: OwnExercise; onChanged: () => void; onGone: () => void }) {
  const { colors } = useTheme();
  const { exercises } = useServices();
  const { show } = useToast();
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const { id, name } = p.exercise;
  const failed = (what: string, says: string) => (error: unknown) => {
    addLog(`[Lifting] Could not ${what}: ${String(error)}`, "ERROR");
    show(says);
  };

  async function remove() {
    const { undo } = await exercises.removeOwn(id);
    p.onGone();
    show("Exercise deleted.", {
      undo: () =>
        void undo().catch(
          failed("bring the exercise back", "The exercise couldn’t be brought back."),
        ),
    });
  }

  const action = (icon: "pencil" | "delete", label: string, onPress: () => void) => {
    const color = icon === "delete" ? colors.redInk : colors.ink;
    return (
      <Press
        label={label}
        onPress={() => {
          setMenu(false);
          onPress();
        }}
        style={styles.action}
      >
        <Icon name={icon} color={color} />
        <Text style={[styles.plain, { color }]}>{label}</Text>
      </Press>
    );
  };
  return (
    <>
      <Press label={`More for ${name}`} onPress={() => setMenu(true)} style={styles.star}>
        <Icon name="ellipsis" />
      </Press>
      <Sheet title={name} open={menu} onClose={() => setMenu(false)}>
        {action("pencil", "Edit", () => setEditing(true))}
        {action("delete", "Delete", () => {
          remove().catch(
            failed("delete the exercise", "The exercise couldn’t be deleted. Try again."),
          );
        })}
      </Sheet>
      <NewExerciseSheet
        name={editing ? name : null}
        edit={p.exercise}
        onClose={() => setEditing(false)}
        onMade={() => {
          setEditing(false);
          p.onChanged();
        }}
      />
    </>
  );
}

function Favorite({ id, favorites }: { id: string; favorites: string[] }) {
  const { colors } = useTheme();
  const { exercises } = useServices();
  const { show } = useToast();
  /** What was tapped here, before it is read again. */
  const [tapped, setTapped] = useState<boolean>();
  const on = tapped ?? favorites.includes(id);
  return (
    <Press
      label={on ? "Remove from favorites" : "Add to favorites"}
      state={{ selected: on }}
      onPress={() => {
        setTapped(!on);
        exercises.setFavorite(id, !on).catch((error: unknown) => {
          addLog(`[Lifting] The favorite can't be saved: ${String(error)}`, "ERROR");
          setTapped(on);
          show("That couldn’t be saved. Try again.");
        });
      }}
      scale={0.88}
      style={styles.star}
    >
      <Icon name="star" color={on ? colors.action : colors.ink} filled={on} />
    </Press>
  );
}

/** Android keeps an animation running behind other apps. */
function useInFront() {
  const [inFront, setInFront] = useState(AppState.currentState !== "background");
  useEffect(() => {
    const change = AppState.addEventListener("change", (now) => setInFront(now !== "background"));
    return () => change.remove();
  }, []);
  return inFront;
}

/** Only the page on top plays. */
function Movement({ exercise: { id } }: { exercise: CatalogExercise }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const onTop = useIsFocused();
  const inFront = useInFront();
  const playing = onTop && inFront && !reduced;
  const image = useRef<Image>(null);
  useEffect(() => {
    // `autoplay` counts only while the file loads. A page that closes has no picture anymore.
    const done = playing ? image.current?.startAnimating() : image.current?.stopAnimating();
    done?.catch(() => {});
  }, [playing]);
  return (
    <Image
      ref={image}
      testID="movement"
      source={animation(id)}
      placeholder={still(id)}
      placeholderContentFit="contain"
      contentFit="contain"
      autoplay={playing}
      accessible
      accessibilityRole="image"
      accessibilityLabel="Animation"
      style={[styles.movement, { borderColor: colors.line }]}
    />
  );
}

function Equipment({ exercise }: { exercise: CatalogExercise }) {
  const { colors } = useTheme();
  const kind = gearOf(exercise);
  return (
    <View style={styles.equipment}>
      {kind && <Gear kind={kind} />}
      <Text style={[styles.equipmentName, { color: colors.ink }]}>{equipmentOf(exercise)}</Text>
    </View>
  );
}

function Steps({ steps }: { steps: string[] }) {
  const { colors } = useTheme();
  return (
    <View style={styles.steps}>
      {steps.map((step, i) => (
        <View key={i} testID="step" accessible style={styles.step}>
          <Text style={[styles.number, { color: colors.ink }]}>{`${i + 1}.`}</Text>
          <Text style={[styles.stepText, { color: colors.ink }]}>{step}</Text>
        </View>
      ))}
    </View>
  );
}

function Muscles(p: { exercise: CatalogExercise; own: boolean }) {
  const { id, primary, secondary } = p.exercise;
  const { colors } = useTheme();
  // We don't know the joints of an own exercise.
  const { joints, status } = p.own ? { joints: [], status: undefined } : biomech(id);
  const levels: BodyLevels = {};
  for (const muscle of secondary) levels[muscle] = "helping";
  for (const muscle of primary) levels[muscle] = "main";
  return (
    <View style={styles.muscles}>
      <BodyMap levels={levels} />
      <View style={styles.key}>
        <KeyLine color="redInk" name="Main" muscles={primary} />
        <KeyLine color="bodyHelping" name="Helping" muscles={secondary} />
      </View>
      {joints.length > 0 && (
        <Section title="Joints">
          {joints.map((joint) => (
            <View key={joint} accessible style={[styles.joint, { borderColor: colors.line }]}>
              <Text style={[styles.plain, { color: colors.ink }]}>{JOINT_PLAIN[joint]}</Text>
              <Text style={[styles.small, { color: colors.ink2 }]}>{joint}</Text>
            </View>
          ))}
          {status === "derived" && (
            <Text style={[styles.small, styles.estimate, { color: colors.ink2 }]}>
              Our estimate, not checked.
            </Text>
          )}
        </Section>
      )}
    </View>
  );
}

function KeyLine({ color, name, muscles }: { color: ColorName; name: string; muscles: Muscle[] }) {
  const { colors } = useTheme();
  if (!muscles.length) return null;
  return (
    <View style={styles.keyLine}>
      <View testID="dot" style={[styles.dot, { backgroundColor: colors[color] }]} />
      <Text style={[styles.keyText, { color: colors.ink }]}>
        {`${name}: ${muscles.map((muscle) => MUSCLE_NAME[muscle]).join(", ")}`}
      </Text>
    </View>
  );
}

function Others(p: { exercise: CatalogExercise; body: Body; onOpen: Open }) {
  const {
    exercise: { id },
    body,
    onOpen,
  } = p;
  const fitting = (other: string | undefined) => {
    const found = other ? byId(other) : undefined;
    return found && fitsBody(found, body) ? found : undefined;
  };
  const { easier, harder } = ladder(id);
  const steps = [
    { over: "Easier", exercise: fitting(easier) },
    { over: "Harder", exercise: fitting(harder) },
  ].flatMap(({ over, exercise }) => (exercise ? [{ over, exercise }] : []));
  const versions = variations(id).filter((other) => other !== easier && other !== harder);
  const others = similar(id, body).map((other) => other.id);
  const alike = [...new Set([...versions.slice(0, VERSIONS), ...others, ...versions])]
    .filter((other) => other !== easier && other !== harder)
    .flatMap((other) => fitting(other) ?? [])
    .slice(0, ROWS);
  const right = <Icon name="chevron-right" size={18} />;
  return (
    <>
      {steps.length > 0 && (
        <Section title="Easier and harder">
          {steps.map(({ over, exercise }) => (
            <ExerciseRow
              key={over}
              over={over}
              exercise={exercise}
              onPress={onOpen}
              right={right}
            />
          ))}
        </Section>
      )}
      {alike.length > 0 && (
        <Section title="Similar">
          {alike.map((exercise) => (
            <ExerciseRow key={exercise.id} exercise={exercise} onPress={onOpen} right={right} />
          ))}
        </Section>
      )}
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: SIZE.gutter, paddingBottom: 24 },
  right: { flexDirection: "row", marginRight: -12 },
  star: {
    width: SIZE.touch,
    height: SIZE.touch,
    alignItems: "center",
    justifyContent: "center",
  },
  action: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 },
  name: { marginBottom: 12, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  // The pictures are drawn on white, also in dark.
  movement: {
    width: "100%",
    aspectRatio: 4 / 3,
    borderWidth: 1,
    borderRadius: SIZE.sheetRadius,
    backgroundColor: "#fff",
    filter: PAPER,
  },
  equipment: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: SIZE.touch,
    marginVertical: 12,
  },
  equipmentName: { flex: 1, fontFamily: FONT.semibold, fontSize: SIZE.h3 },
  steps: { gap: 10, paddingTop: 14 },
  step: { flexDirection: "row", gap: 8 },
  number: { minWidth: 20, fontFamily: FONT.bold, fontSize: SIZE.text },
  stepText: { flex: 1, fontFamily: FONT.medium, fontSize: SIZE.text },
  muscles: { paddingTop: 14 },
  key: { gap: 6, marginTop: 10 },
  keyLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 12, height: 12, borderRadius: 4 },
  keyText: { flex: 1, fontFamily: FONT.semibold, fontSize: SIZE.text },
  section: { marginTop: 26 },
  heading: { marginBottom: 4, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  joint: { paddingVertical: 10, borderBottomWidth: 1 },
  plain: { fontFamily: FONT.semibold, fontSize: SIZE.h3 },
  small: { fontFamily: FONT.medium, fontSize: SIZE.small },
  estimate: { marginTop: 10 },
});
