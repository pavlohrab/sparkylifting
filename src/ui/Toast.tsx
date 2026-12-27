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
import { FONT, SIZE, SPRING, useTheme } from "../theme";
import { Press } from "./Press";

type Message = { id: number; text: string; undo: (() => void) | undefined };
type Show = (text: string, options?: { undo?: () => void }) => void;

const ToastContext = createContext<{ show: Show } | null>(null);

export function useToast(): { show: Show } {
  const toast = useContext(ToastContext);
  if (!toast) throw new Error("ToastProvider is missing");
  return toast;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<Message | null>(null);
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
    const timer = setTimeout(() => setMessage(null), 4500);
    return () => clearTimeout(timer);
  }, [message]);
  return (
    <ToastContext.Provider value={toast}>
      <View style={styles.app}>
        {children}
        {message && <Toast key={message.id} {...message} onClose={() => setMessage(null)} />}
      </View>
    </ToastContext.Provider>
  );
}

function Toast({ text, undo, onClose }: Message & { onClose: () => void }) {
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
      style={[styles.toast, { bottom: bottom + 12, backgroundColor: colors.ink }, rising]}
    >
      <Text style={[styles.text, styles.message, { color: colors.bg }]}>{text}</Text>
      {undo && (
        <Press
          label="Undo"
          style={styles.undo}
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
