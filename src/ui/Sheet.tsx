import {
  type ComponentRef,
  createContext,
  type Dispatch,
  type ReactNode,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import {
  AccessibilityInfo,
  BackHandler,
  Keyboard,
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { addLog } from "../log";
import { FONT, SHEET_SPRING, SIZE, useTheme } from "../theme";
import { Icon } from "./Icon";
import { Press } from "./Press";
import { useToastAbove } from "./Toast";

type SheetProps = {
  title: string;
  open: boolean;
  /** While it runs, or until its promise settles, the sheet doesn't ask again. */
  onClose: () => void | Promise<void>;
  children: ReactNode;
  footer?: ReactNode;
};
/** One opening of a sheet. It is gone when it isn't in the list. */
type Opening = { id: number; state: "open" | "leaving"; sheet: SheetProps };
type Change = Opening | { id: number; state: "leaving" } | { id: number; state: "gone" };

/** A new opening has a new id, so a sheet that leaves never opens again. */
function change(list: Opening[], next: Change): Opening[] {
  if (next.state === "gone") return list.filter((one) => one.id !== next.id);
  if (next.state === "open" && !list.some((one) => one.id === next.id)) return [...list, next];
  return list.map((one) => (one.id === next.id ? { ...one, ...next } : one));
}

const Changes = createContext<Dispatch<Change> | null>(null);
const Covered = createContext(false);
const SLIDE = { duration: 200 };
let openings = 0;

/** Around the screens, inside ToastProvider. It draws the sheets above them. */
export function SheetHost({ children }: { children: ReactNode }) {
  const [list, dispatch] = useReducer(change, []);
  const [keyboard, setKeyboard] = useState(0);
  useEffect(() => {
    const up = Keyboard.addListener("keyboardDidShow", (e) => setKeyboard(e.endCoordinates.height));
    const down = Keyboard.addListener("keyboardDidHide", () => setKeyboard(0));
    return () => {
      up.remove();
      down.remove();
    };
  }, []);
  const last = list.at(-1);
  return (
    <Changes.Provider value={dispatch}>
      <View style={styles.fill}>
        <Covered.Provider value={list.length > 0}>{children}</Covered.Provider>
        {list.map((one) => (
          <Layer
            key={one.id}
            {...one}
            top={one === last}
            keyboard={one === last ? keyboard : 0}
            dispatch={dispatch}
          />
        ))}
      </View>
    </Changes.Provider>
  );
}

/** Around the screens, inside SheetHost. A screen reader skips them behind a sheet. */
export function BehindSheet({ children }: { children: ReactNode }) {
  const covered = useContext(Covered);
  return (
    <View style={styles.fill} importantForAccessibility={covered ? "no-hide-descendants" : "auto"}>
      {children}
    </View>
  );
}

/** Draws nothing here. It hands its content to the host for as long as it is open. */
export function Sheet(p: SheetProps) {
  const dispatch = useContext(Changes);
  if (!dispatch) throw new Error("SheetHost is missing");
  const id = useRef(0);
  useLayoutEffect(() => {
    if (!p.open) return;
    const now = ++openings;
    id.current = now;
    return () => dispatch({ id: now, state: "leaving" });
  }, [dispatch, p.open]);
  useLayoutEffect(() => {
    if (p.open) dispatch({ id: id.current, state: "open", sheet: p });
  }, [dispatch, p]);
  return null;
}

function Layer({
  id,
  state,
  sheet,
  top,
  keyboard,
  dispatch,
}: Opening & { top: boolean; keyboard: number; dispatch: Dispatch<Change> }) {
  const { title, children, footer } = sheet;
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions().height;
  const reduced = useReducedMotion();
  const [foot, setFoot] = useState(0);
  const heading = useRef<ComponentRef<typeof Text>>(null);
  const risen = useRef(false);
  const focused = useRef(false);
  const asking = useRef(false);
  const [answers, setAnswers] = useState(0);
  const live = state === "open" && top;

  const height = useSharedValue(screen);
  const y = useSharedValue(screen);
  const lift = useSharedValue(0);
  const leaving = useSharedValue(false);

  /** Every way of closing. */
  const close = () => {
    if (asking.current) return;
    asking.current = true;
    const answered = () => {
      asking.current = false;
      setAnswers((count) => count + 1);
    };
    let saving: void | Promise<void> = undefined;
    try {
      if (live) saving = sheet.onClose();
    } finally {
      if (saving) void saving.catch((e) => addLog(String(e), "ERROR")).then(answered);
      else answered();
    }
  };
  const back = useEffectEvent(close);
  // One listener for each opening, never renewed, so the last one is always the sheet on top.
  useEffect(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      back();
      return true;
    });
    return () => listener.remove();
  }, []);

  const focus = () => {
    if (focused.current || !heading.current) return;
    focused.current = true;
    AccessibilityInfo.sendAccessibilityEvent(heading.current, "focus");
  };
  const rise = (velocity: number) => {
    "worklet";
    y.set(
      withSpring(0, { ...SHEET_SPRING, velocity }, (done) => {
        if (done) scheduleOnRN(focus);
      }),
    );
  };
  const onLayout = (e: LayoutChangeEvent) => {
    const now = e.nativeEvent.layout.height;
    height.set(now);
    if (risen.current || state !== "open") return;
    risen.current = true;
    y.set(reduced ? 0 : now);
    if (reduced) focus();
    else scheduleOnUI(rise, 0);
  };

  const leave = useEffectEvent(() => {
    if (top) Keyboard.dismiss();
    const gone = () => dispatch({ id, state: "gone" });
    if (reduced) return gone();
    scheduleOnUI(() => {
      "worklet";
      leaving.set(true);
      // It also ends here when something stops the animation.
      y.set(withTiming(height.get() + lift.get(), SLIDE, () => scheduleOnRN(gone)));
    });
  });
  useEffect(() => {
    if (state === "leaving") leave();
  }, [state]);
  // The parent has answered. When it closes the sheet, leaving takes over before anything moves.
  const stay = useEffectEvent(() => {
    if (state === "open") scheduleOnUI(rise, 0);
  });
  useEffect(() => {
    if (answers) stay();
  }, [answers]);
  useEffect(() => {
    lift.set(reduced ? keyboard : withTiming(keyboard, SLIDE));
  }, [keyboard, lift, reduced]);
  useToastAbove(state === "open" && footer ? foot : 0);

  const swipe = usePanGesture({
    testID: "swipe",
    enabled: live,
    activeOffsetY: 10,
    onUpdate: (e) => {
      "worklet";
      if (!leaving.get()) y.set(Math.max(0, y.get() + e.changeY));
    },
    onDeactivate: (e) => {
      "worklet";
      if (leaving.get()) return;
      if (!e.canceled && (e.translationY > height.get() / 3 || e.velocityY > 800))
        scheduleOnRN(close); // It waits here for the answer.
      else rise(e.velocityY);
    },
  });
  const moving = useAnimatedStyle(() => ({
    transform: [{ translateY: y.get() - lift.get() }],
  }));
  const fading = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, 1 - y.get() / height.get())),
  }));

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents={state === "open" ? "auto" : "none"}
      accessibilityViewIsModal={top}
      importantForAccessibility={top ? "auto" : "no-hide-descendants"}
    >
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.shade }, fading]}>
        <Pressable testID="beside" accessible={false} style={styles.fill} onPress={close} />
      </Animated.View>
      <Animated.View
        testID="sheet"
        pointerEvents={live ? "auto" : "none"}
        onLayout={onLayout}
        style={[
          styles.sheet,
          { maxHeight: Math.min(screen * 0.9, screen - keyboard - insets.top) },
          moving,
        ]}
      >
        <View style={[styles.background, { backgroundColor: colors.bg }]} />
        <GestureDetector gesture={swipe}>
          <View testID="head" collapsable={false} style={styles.top}>
            <Text
              ref={heading}
              accessibilityRole="header"
              style={[styles.title, { color: colors.ink }]}
            >
              {title}
            </Text>
            <Press label="Close" onPress={close} style={styles.close} scale={0.88}>
              <Icon name="x" />
            </Press>
          </View>
        </GestureDetector>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          style={styles.scroll}
          contentContainerStyle={{
            paddingHorizontal: SIZE.gutter,
            paddingBottom: 16 + (footer ? 0 : insets.bottom),
          }}
        >
          {children}
        </ScrollView>
        {footer && (
          <View
            testID="foot"
            style={[styles.foot, { borderColor: colors.line, paddingBottom: insets.bottom + 18 }]}
            onLayout={(e) => setFoot(e.nativeEvent.layout.height)}
          >
            {footer}
          </View>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  sheet: { position: "absolute", left: 0, right: 0, bottom: 0 },
  // It goes on below the screen, for when the spring lifts the sheet too far.
  background: {
    ...StyleSheet.absoluteFill,
    bottom: -200,
    borderTopLeftRadius: SIZE.sheetRadius,
    borderTopRightRadius: SIZE.sheetRadius,
  },
  top: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 14,
    paddingBottom: 4,
    paddingLeft: SIZE.gutter,
    paddingRight: 8,
  },
  title: { flex: 1, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  close: {
    minWidth: SIZE.touch,
    minHeight: SIZE.touch,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  foot: { gap: 10, paddingTop: 12, paddingHorizontal: SIZE.gutter, borderTopWidth: 1 },
});
