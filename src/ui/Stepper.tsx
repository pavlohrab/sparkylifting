import { NavigationContext } from "@react-navigation/native";
import * as Haptics from "expo-haptics";
import {
  type ComponentProps,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { BackHandler, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { typedNumber } from "../core/typedNumber";
import { type ColorName, FONT, SIZE, SPRING, useTheme } from "../theme";
import { Icon } from "./Icon";
import { takeTyped, whileTyping } from "./typing";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** A held button: the first repeat, the next ones, and from the tenth step on. */
const WAIT = 400;
const EVERY = 90;
const FASTER = 45;
const FASTER_AFTER = 10;

type StepperProps = {
  label: string;
  /** The value says what it counts, so the label is only spoken. */
  bare?: boolean;
  value: string;
  /** Behind it, where the usual one wouldn't show. */
  back?: ColorName;
  /** `null` at the end of the range. */
  onLess: (() => void) | null;
  onMore: (() => void) | null;
  /** With it, a tap on the number opens a field. A time such as "2:00" comes as seconds. */
  onType?: (value: number) => void;
  /** `onType` also gets each number on its way, for a button that says it. */
  live?: boolean | undefined;
  /** What a typed number is held between. */
  min?: number;
  max?: number;
  /** Stands after the number. "s" and "seconds" also take a time. "kg", "km/h" and "%" take decimals. */
  unit?: string;
  /** What a screen reader says in place of the value and the unit. */
  spoken?: string;
};

export function Stepper(p: StepperProps) {
  const { label, value, onLess, onMore, unit } = p;
  const { colors } = useTheme();
  const what = label.toLowerCase();
  const { typing, text, inSeconds, open, write, take } = useTyping(p);
  const close = typing
    ? () => {
        Keyboard.dismiss();
        take();
      }
    : null;
  return (
    <View style={styles.stepper}>
      {!p.bare && (
        <Text
          accessible={false}
          importantForAccessibility="no"
          style={[styles.label, { color: colors.ink2 }]}
        >
          {label}
        </Text>
      )}
      <View style={[styles.bar, { backgroundColor: colors[p.back ?? "soft"] }]}>
        <Step label={`Less ${what}`} icon="minus" onStep={onLess} onClose={close} />
        {typing ? (
          <View style={styles.typing}>
            <TextInput
              accessibilityLabel={label}
              accessibilityHint={inSeconds ? "Seconds" : undefined}
              value={text}
              onChangeText={write}
              onSubmitEditing={take}
              onBlur={take}
              autoFocus
              selectTextOnFocus
              autoComplete="off"
              keyboardType={hasDecimals(p.unit) ? "decimal-pad" : "number-pad"}
              returnKeyType="done"
              style={[styles.field, { color: colors.ink, backgroundColor: colors.bg }]}
            />
            {inSeconds && (
              <Text
                accessible={false}
                importantForAccessibility="no"
                pointerEvents="none"
                maxFontSizeMultiplier={1.3}
                style={[styles.unit, { color: colors.ink2 }]}
              >
                s
              </Text>
            )}
          </View>
        ) : (
          <Value
            label={label}
            value={value}
            unit={unit}
            spoken={p.spoken}
            onPress={p.onType && open}
            onLess={onLess}
            onMore={onMore}
          />
        )}
        <Step label={`More ${what}`} icon="plus" onStep={onMore} onClose={close} />
      </View>
    </View>
  );
}

function takeStep(step: () => void) {
  takeTyped();
  step();
  // A phone without a motor still counts.
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

/** The newest of a callback, for timers and listeners that outlive a render. */
function useLatest<T>(value: T) {
  const latest = useRef(value);
  useLayoutEffect(() => {
    latest.current = value;
  });
  return latest;
}

/** Steps again and again while held. */
function useHold(onStep: (() => void) | null) {
  const latest = useLatest(onStep);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The hold has stepped, so the release adds nothing. */
  const repeated = useRef(false);
  const navigation = useContext(NavigationContext);
  const stop = () => clearTimeout(timer.current);
  useEffect(() => {
    const off = navigation?.addListener("blur", () => clearTimeout(timer.current));
    return () => {
      off?.();
      clearTimeout(timer.current);
    };
  }, [navigation]);
  function repeat(after: number, taken: number) {
    timer.current = setTimeout(() => {
      if (!latest.current) return;
      repeated.current = true;
      takeStep(latest.current);
      repeat(taken + 1 < FASTER_AFTER ? EVERY : FASTER, taken + 1);
    }, after);
  }
  return {
    start: () => {
      stop();
      repeat(WAIT, 0);
    },
    stop,
    touch: () => {
      repeated.current = false;
    },
    tap: () => {
      if (!repeated.current && latest.current) takeStep(latest.current);
      repeated.current = false;
    },
  };
}

function Step(p: {
  label: string;
  icon: "minus" | "plus";
  onStep: (() => void) | null;
  /** While a number is typed, a press only takes it. */
  onClose: (() => void) | null;
}) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const moving = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const hold = useHold(p.onStep);
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={p.label}
      // The number between them goes up and down for a screen reader.
      importantForAccessibility="no"
      disabled={!p.onStep}
      onTouchStart={hold.touch}
      onPressIn={() => {
        if (!reduced)
          scale.set(withTiming(0.85, { duration: 80, easing: Easing.out(Easing.quad) }));
        if (!p.onClose) hold.start();
      }}
      onPressOut={() => {
        scale.set(withSpring(1, SPRING));
        hold.stop();
      }}
      onPress={p.onClose ?? hold.tap}
      style={[styles.step, { opacity: p.onStep ? 1 : 0.35 }, moving]}
    >
      <Icon name={p.icon} size={18} />
    </AnimatedPressable>
  );
}

const hasDecimals = (unit: string | undefined) => ["kg", "km/h", "%"].includes(unit ?? "");

/** A time where one is meant, else a number, which is whole unless it can have decimals. */
function read(text: string, time: boolean, decimals = false): number | null {
  const typed = text.trim();
  const clock = time ? /^(\d+):([0-5]\d)$/.exec(typed) : null;
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  return decimals || /^\d+$/.test(typed) ? typedNumber(typed) : null;
}

/** The open field. It takes its number once, however it is left. */
function useTyping({ value, unit, min = 0, max = Infinity, onType, live }: StepperProps) {
  const inSeconds = unit === "s" || unit === "seconds" || value.includes(":");
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState(value);
  // Also read by listeners, which must not take a number twice.
  const draft = useRef<{ from: string; text: string } | null>(null);
  const navigation = useContext(NavigationContext);
  const give = (text: string) => {
    const number = read(text, inSeconds, hasDecimals(unit));
    if (number !== null) onType?.(Math.min(max, Math.max(min, number)));
  };
  const take = () => {
    const typed = draft.current;
    if (!typed) return;
    draft.current = null;
    setTyping(false);
    if (typed.text !== typed.from) give(typed.text);
  };
  const latest = useLatest(take);
  useEffect(() => {
    if (!typing) return;
    const leave = () => latest.current();
    const closed = whileTyping(leave);
    // Back hides the keyboard and leaves the cursor in the field.
    const hidden = Keyboard.addListener("keyboardDidHide", leave);
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      leave();
      return true;
    });
    const off = navigation?.addListener("blur", leave);
    return () => {
      closed();
      hidden.remove();
      back.remove();
      off?.();
    };
  }, [typing, navigation, latest]);
  // A field that goes with its screen takes nothing: its owner may be gone too.
  useEffect(
    () => () => {
      draft.current = null;
    },
    [],
  );
  return {
    typing,
    text,
    inSeconds,
    open: () => {
      takeTyped();
      // The number keys have no colon.
      const from = String((inSeconds ? read(value, true) : null) ?? value);
      draft.current = { from, text: from };
      setText(from);
      setTyping(true);
    },
    write: (next: string) => {
      if (draft.current) draft.current.text = next;
      setText(next);
      // An empty field, or one that can't be read, is as it was
      const from = draft.current?.from;
      if (live && from !== undefined) {
        give(read(next, inSeconds, hasDecimals(unit)) === null ? from : next);
      }
    },
    take,
  };
}

/** A new value jumps a little. */
function Value(p: {
  label: string;
  value: string;
  unit: string | undefined;
  spoken: string | undefined;
  onPress: ComponentProps<typeof Pressable>["onPress"] | undefined;
  onLess: (() => void) | null;
  onMore: (() => void) | null;
}) {
  const { label, value, unit } = p;
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const shown = useRef(value);
  useEffect(() => {
    if (shown.current === value) return;
    shown.current = value;
    if (!reduced)
      scale.set(withSequence(withTiming(1.18, { duration: 70 }), withSpring(1, SPRING)));
  }, [reduced, scale, value]);
  const moving = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const unitSaid = unit === "s" ? "seconds" : unit;
  const said = p.spoken ?? (unitSaid ? `${value} ${unitSaid}` : value);
  return (
    <Pressable
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={`${label}, ${said}`}
      accessibilityLiveRegion="polite"
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={({ nativeEvent }) => {
        const step = nativeEvent.actionName === "increment" ? p.onMore : p.onLess;
        if (step) takeStep(step);
      }}
      onPress={p.onPress}
      style={styles.value}
    >
      <Animated.View style={moving}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.number, { color: colors.ink }]}>
          {unit ? `${value} ${unit}` : value}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stepper: { gap: 4 },
  label: { fontFamily: FONT.medium, fontSize: SIZE.small },
  bar: { flexDirection: "row", alignItems: "center", borderRadius: 24 },
  step: { width: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
  value: { flex: 1, minHeight: 48, justifyContent: "center" },
  number: {
    textAlign: "center",
    fontFamily: FONT.bold,
    fontSize: SIZE.text,
    fontVariant: ["tabular-nums"],
  },
  typing: { flex: 1, justifyContent: "center" },
  unit: { position: "absolute", right: 8, fontFamily: FONT.medium, fontSize: SIZE.small },
  field: {
    minHeight: 48,
    padding: 0,
    borderRadius: SIZE.fieldRadius,
    textAlign: "center",
    fontFamily: FONT.bold,
    fontSize: SIZE.text,
    fontVariant: ["tabular-nums"],
  },
});
