import { useIsFocused } from "@react-navigation/native";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { AccessibilityInfo, StyleSheet, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FONT, SIZE, SPRING, TOUCH_SLOP, useTheme } from "../theme";
import { Press } from "./Press";
import { useKeyboard } from "./useKeyboard";

type Message = { id: number; text: string; undo: (() => void) | undefined };
type Show = (text: string, options?: { undo?: () => void }) => void;

const TIME = 4500;
/** Longer when there is something to take back. */
const UNDO_TIME = 8000;
type Toasts = { show: Show; hide: () => void };
const ToastContext = createContext<Toasts | null>(null);

/** The heights kept free below the toast, by footers and the bar of the tabs. The last one wins. */
const AboveContext = createContext<((change: (old: Foot[]) => Foot[]) => void) | null>(null);
type Foot = { height: number };

/**
 * The places that screens keep for the message, and the open sheets that lie over them. A store, so
 * only the places draw again when another one comes.
 */
function places() {
  const slots: object[] = [];
  let sheets = 0;
  let message: ReactNode = null;
  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach((listener) => listener());
  return {
    listen: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    say: (next: ReactNode) => {
      message = next;
      tell();
    },
    /** The last one wins, and one `under` wins over none. */
    addSlot: (slot: object, under: boolean) => {
      if (under) slots.unshift(slot);
      else slots.push(slot);
      tell();
      return () => {
        slots.splice(slots.indexOf(slot), 1);
        tell();
      };
    },
    addSheet: () => {
      sheets += 1;
      tell();
      return () => {
        sheets -= 1;
        tell();
      };
    },
    /** What this slot draws. */
    of: (slot: object) => (sheets === 0 && slots.at(-1) === slot ? message : null),
    isHeld: () => sheets === 0 && slots.length > 0,
  };
}
const PlacesContext = createContext<ReturnType<typeof places> | null>(null);

/** How much the keyboard covers. A message that comes later has to know it too. */
const KeyboardContext = createContext(0);

/**
 * Room for the message in the column of a screen. It takes space, so the message lies over nothing.
 * It stands above the buttons at the foot, which then stay where they are when it comes or goes.
 * Every `Screen` has one at its end, `under` any that a screen puts above its foot.
 * `bottom`: nothing is under it. `tabs`: the height of the bar of the tabs under it.
 * `keep`: so much stays free under the message, for a button that floats there.
 */
export function ToastSlot({ bottom = false, under = false, tabs = 0, keep = 0 }) {
  const store = useContext(PlacesContext)!;
  const focused = useIsFocused();
  const [slot] = useState(() => ({}));
  const insets = useSafeAreaInsets();
  useEffect(
    () => (focused ? store.addSlot(slot, under) : undefined),
    [focused, store, slot, under],
  );
  const message = useSyncExternalStore(store.listen, () => store.of(slot));
  const keyboard = useContext(KeyboardContext);
  if (!message) return null;
  // Behind the keyboard nobody reads it or reaches Undo
  const covered = bottom || tabs ? Math.max(0, keyboard - tabs) : 0;
  return (
    <View style={{ paddingBottom: covered || keep || (bottom ? insets.bottom : 0) }}>
      {message}
    </View>
  );
}

/** While a sheet is open, the message lies over it, as over every other screen. */
export function useToastOverSheet(open: boolean) {
  const store = useContext(PlacesContext);
  useEffect(() => (open && store ? store.addSheet() : undefined), [open, store]);
}

/**
 * Lifts the toast above a footer of this height, for as long as it isn't 0. With `under`, every
 * other footer wins over this one.
 */
export function useToastAbove(height: number, under = false) {
  const change = useContext(AboveContext);
  useEffect(() => {
    if (!change || !height) return;
    const foot = { height };
    change((old) => (under ? [foot, ...old] : [...old, foot]));
    return () => change((old) => old.filter((other) => other !== foot));
  }, [change, height, under]);
}

export function useToast(): Toasts {
  const toast = useContext(ToastContext);
  if (!toast) throw new Error("ToastProvider is missing");
  return toast;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<Message | null>(null);
  const [feet, setFeet] = useState<Foot[]>([]);
  const count = useRef(0);
  const [store] = useState(places);
  const keyboard = useKeyboard();
  const toast = useMemo(() => {
    const show: Show = (text, options) => {
      count.current += 1;
      setMessage({ id: count.current, text, undo: options?.undo });
      AccessibilityInfo.announceForAccessibility(text);
    };
    return { show, hide: () => setMessage(null) };
  }, []);
  useEffect(() => {
    if (!message) return;
    const close = () => setMessage(null);
    const base = message.undo ? UNDO_TIME : TIME;
    let timer = setTimeout(close, base);
    let gone = false;
    // Android gives more time to a person who asked for it in its settings.
    void AccessibilityInfo.getRecommendedTimeoutMillis(base).then((time) => {
      if (gone || time <= base) return;
      clearTimeout(timer);
      timer = setTimeout(close, time);
    });
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [message]);
  const isHeld = useSyncExternalStore(store.listen, store.isHeld);
  useEffect(() => {
    store.say(
      message && <Toast key={message.id} {...message} onClose={() => setMessage(null)} isInPlace />,
    );
  }, [message, store]);
  return (
    <ToastContext.Provider value={toast}>
      <PlacesContext.Provider value={store}>
        <View style={styles.app}>
          <KeyboardContext.Provider value={keyboard}>
            <AboveContext.Provider value={setFeet}>{children}</AboveContext.Provider>
          </KeyboardContext.Provider>
          {message && !isHeld && (
            <Toast
              key={message.id}
              {...message}
              foot={feet.at(-1)?.height}
              keyboard={keyboard}
              onClose={() => setMessage(null)}
            />
          )}
        </View>
      </PlacesContext.Provider>
    </ToastContext.Provider>
  );
}

function Toast({
  text,
  undo,
  foot,
  keyboard = 0,
  isInPlace = false,
  onClose,
}: Message & {
  foot?: number | undefined;
  /** It lifts the sheet, and the message over the sheet with it. */
  keyboard?: number;
  isInPlace?: boolean;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const reduced = useReducedMotion();
  // In its own room it doesn't slide, or it would pass over the buttons under it
  const below = useSharedValue(reduced || isInPlace ? 0 : 70);
  useEffect(() => {
    below.set(withSpring(0, SPRING));
  }, [below]);
  const rising = useAnimatedStyle(() => ({ transform: [{ translateY: below.value }] }));
  return (
    <Animated.View
      testID="toast"
      style={[
        styles.toast,
        isInPlace
          ? styles.inPlace
          : [styles.over, { bottom: (foot ?? (keyboard ? 0 : bottom)) + keyboard + 12 }],
        { backgroundColor: colors.ink },
        // With Undo the room at the right is part of its button
        !!undo && styles.withUndo,
        rising,
      ]}
    >
      <Text style={[styles.text, styles.message, { color: colors.bg }]}>{text}</Text>
      {undo && (
        <Press
          label="Undo"
          style={styles.undo}
          hitSlop={TOUCH_SLOP}
          onPress={() => {
            onClose();
            undo();
          }}
        >
          <Text style={[styles.text, styles.underlined, { color: colors.bg }]}>Undo</Text>
        </Press>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1 },
  over: { position: "absolute", left: SIZE.gutter, right: SIZE.gutter },
  inPlace: { marginHorizontal: SIZE.gutter, marginVertical: 8 },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: SIZE.toastRadius,
  },
  text: { fontFamily: FONT.semibold, fontSize: SIZE.text },
  message: { flex: 1, paddingVertical: 13 },
  withUndo: { paddingRight: 0 },
  undo: { minWidth: SIZE.touch, minHeight: SIZE.touch, justifyContent: "center", paddingRight: 16 },
  underlined: { textAlign: "right", textDecorationLine: "underline" },
});
