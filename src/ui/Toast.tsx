import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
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

type Message = { id: number; text: string; undo: (() => void) | undefined };
type Show = (text: string, options?: { undo?: () => void }) => void;

const TIME = 4500;
/** Longer when there is something to take back. */
const UNDO_TIME = 8000;
const ToastContext = createContext<{ show: Show } | null>(null);

/** The heights kept free below the toast, by footers and the bar of the tabs. The last one wins. */
const AboveContext = createContext<((change: (old: Foot[]) => Foot[]) => void) | null>(null);
type Foot = { height: number };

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

export function useToast(): { show: Show } {
  const toast = useContext(ToastContext);
  if (!toast) throw new Error("ToastProvider is missing");
  return toast;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<Message | null>(null);
  const [feet, setFeet] = useState<Foot[]>([]);
  const count = useRef(0);
  const toast = useMemo(() => {
    const show: Show = (text, options) => {
      count.current += 1;
      setMessage({ id: count.current, text, undo: options?.undo });
      AccessibilityInfo.announceForAccessibility(text);
    };
    return { show };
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
  return (
    <ToastContext.Provider value={toast}>
      <View style={styles.app}>
        <AboveContext.Provider value={setFeet}>{children}</AboveContext.Provider>
        {message && (
          <Toast
            key={message.id}
            {...message}
            foot={feet.at(-1)?.height}
            onClose={() => setMessage(null)}
          />
        )}
      </View>
    </ToastContext.Provider>
  );
}

function Toast({
  text,
  undo,
  foot,
  onClose,
}: Message & { foot: number | undefined; onClose: () => void }) {
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const below = useSharedValue(reduced ? 0 : 70);
  useEffect(() => {
    below.set(withSpring(0, SPRING));
  }, [below]);
  const rising = useAnimatedStyle(() => ({ transform: [{ translateY: below.value }] }));
  return (
    <Animated.View
      testID="toast"
      style={[styles.toast, { bottom: (foot ?? bottom) + 12, backgroundColor: colors.ink }, rising]}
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
  toast: {
    position: "absolute",
    left: SIZE.gutter,
    right: SIZE.gutter,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: SIZE.toastRadius,
  },
  text: { fontFamily: FONT.semibold, fontSize: SIZE.text },
  message: { flex: 1, paddingVertical: 13 },
  undo: { minWidth: SIZE.touch, minHeight: SIZE.touch, justifyContent: "center" },
  underlined: { textAlign: "right", textDecorationLine: "underline" },
});
