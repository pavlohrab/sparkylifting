import { useIsFocused } from "@react-navigation/native";
import {
  type ComponentRef,
  createContext,
  type Dispatch,
  type ReactNode,
  type RefObject,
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
import { FONT, SHEET_SPRING, SIZE, TOUCH_SLOP, useTheme } from "../theme";
import { Icon } from "./Icon";
import { Press } from "./Press";
import { useToastAbove, useToastOverSheet } from "./Toast";
import { useKeyboard } from "./useKeyboard";

type SheetProps = {
  title: string;
  open: boolean;
  /**
   * While it runs, or until its promise settles, the sheet doesn't ask again. Return a promise only
   * for something that always ends, such as saving on the phone.
   */
  onClose: () => void | Promise<void>;
  /** For a sheet that follows another one: an arrow, and what the Back button of the phone does. */
  onBack?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** As high as a sheet gets, so that it keeps its height when its content changes. */
  tall?: boolean;
  /** To bring a part of the content into view. */
  scroll?: RefObject<ComponentRef<typeof ScrollView> | null>;
  /** Of what is left for the content. */
  onScrollLayout?: (e: LayoutChangeEvent) => void;
};
/** One opening of a sheet, until it has slid out. `here` is false behind another screen. */
type Opening = { id: number; open: boolean; here: boolean; sheet: SheetProps };
type Change = Opening | { id: number; open: false } | { id: number; gone: true };

/** A new opening has a new id, so a sheet that leaves never opens again. */
function change(list: Opening[], next: Change): Opening[] {
  if ("gone" in next) return list.filter((one) => one.id !== next.id);
  if ("sheet" in next && !list.some((one) => one.id === next.id)) return [...list, next];
  return list.map((one) => (one.id === next.id ? { ...one, ...next } : one));
}

const Changes = createContext<Dispatch<Change> | null>(null);
const Covered = createContext(false);
/** A sheet in a sheet follows the screen of the first one. */
const Here = createContext(true);
/** With less height than this for the content, the footer scrolls with it. */
const ROOM = 120;
/** Android scrolls a field to the edge of the scroll view, so the edge stays above the keyboard. */
const GAP = 12;
const SLIDE = { duration: 200 };
let openings = 0;

/** Inside NavigationContainer. `useRoute` doesn't work in a sheet, so what it needs is a prop. */
export function SheetHost({ children }: { children: ReactNode }) {
  const [list, dispatch] = useReducer(change, []);
  const keyboard = useKeyboard();
  const here = list.filter((one) => one.here);
  const last = here.at(-1);
  // Until it has slid out, because the screens are hidden from a screen reader till then
  useToastOverSheet(here.length > 0);
  // A closing sheet is no longer the front one, so the toast leaves its footer at once.
  const front = here.filter((one) => one.open).at(-1);
  return (
    <Changes.Provider value={dispatch}>
      <View style={styles.fill}>
        <Covered.Provider value={here.length > 0}>{children}</Covered.Provider>
        {list.map((one) => (
          <Here.Provider key={one.id} value={one.here}>
            <Layer
              {...one}
              top={one === last}
              front={one === front}
              covered={one === last ? keyboard : 0}
              dispatch={dispatch}
            />
          </Here.Provider>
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

/** Draws nothing here. The host draws it while it is open and its screen is in front. */
export function Sheet(p: SheetProps) {
  const dispatch = useContext(Changes);
  if (!dispatch) throw new Error("SheetHost is missing");
  const focused = useIsFocused();
  const here = useContext(Here) && focused;
  const id = useRef(0);
  useLayoutEffect(() => {
    if (!p.open) return;
    const now = ++openings;
    id.current = now;
    return () => dispatch({ id: now, open: false });
  }, [dispatch, p.open]);
  useLayoutEffect(() => {
    if (p.open) dispatch({ id: id.current, open: true, here, sheet: p });
  }, [dispatch, here, p]);
  // Before the effects of the next screen, which may focus a field.
  useLayoutEffect(() => {
    if (p.open && here) return () => Keyboard.dismiss();
  }, [here, p.open]);
  return null;
}

function Layer({
  id,
  open,
  here,
  sheet,
  top,
  front,
  covered,
  dispatch,
}: Opening & { top: boolean; front: boolean; covered: number; dispatch: Dispatch<Change> }) {
  const { title, children, footer } = sheet;
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions().height;
  const reduced = useReducedMotion();
  const [head, setHead] = useState(0);
  const [foot, setFoot] = useState(0);
  const heading = useRef<ComponentRef<typeof Text>>(null);
  const measured = useRef(false);
  const focused = useRef(false);
  const asking = useRef(false);
  const [answers, setAnswers] = useState(0);
  const shown = open && here;
  const live = shown && top;
  const bottom = covered ? 0 : insets.bottom;
  const gap = covered ? GAP : 0;

  const height = useSharedValue(screen);
  const y = useSharedValue(screen);
  const lift = useSharedValue(0);
  const leaving = useSharedValue(false);

  /** Every way out. */
  const leave = (how: SheetProps["onClose"]) => {
    if (asking.current) return;
    asking.current = true;
    const answered = () => {
      asking.current = false;
      setAnswers((count) => count + 1);
    };
    let saving: void | Promise<void> = undefined;
    try {
      if (live) saving = how();
    } finally {
      if (saving) void saving.catch((e) => addLog(String(e), "ERROR")).then(answered);
      else answered();
    }
  };
  const close = () => leave(sheet.onClose);
  const goBack = () => leave(sheet.onBack ?? sheet.onClose);
  const back = useEffectEvent(goBack);
  // Never renewed while its screen is in front, so the last one is always the sheet on top.
  useEffect(() => {
    if (!here) return;
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      back();
      return true;
    });
    return () => listener.remove();
  }, [here]);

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
  const show = () => {
    scheduleOnUI(() => {
      "worklet";
      leaving.set(false);
      y.set(reduced ? 0 : Math.min(y.get(), height.get()));
      rise(0);
    });
  };
  const onLayout = (e: LayoutChangeEvent) => {
    height.set(e.nativeEvent.layout.height);
    if (measured.current) return;
    measured.current = true;
    if (shown) show();
  };
  const hide = () => {
    focused.current = false;
    const gone = () => dispatch({ id, gone: true });
    if (reduced && !open) return gone();
    scheduleOnUI(() => {
      "worklet";
      leaving.set(true);
      const out = height.get() + lift.get();
      y.set(
        withTiming(out, { duration: reduced ? 0 : SLIDE.duration }, (done) => {
          // It also ends here when something stops the animation.
          if (!open) scheduleOnRN(gone);
          // Behind another screen it can still grow.
          else if (done) y.set(screen * 2);
        }),
      );
    });
  };
  const move = useEffectEvent(() => {
    if (!shown) hide();
    else if (measured.current) show();
  });
  useEffect(() => move(), [shown, open]);
  // Its screen has answered and the sheet is still there, so it goes back up.
  useEffect(() => {
    if (!answers || !shown) return;
    const soon = setTimeout(move);
    return () => clearTimeout(soon);
  }, [answers, shown]);
  useEffect(() => {
    lift.set(reduced ? covered : withTiming(covered, SLIDE));
  }, [covered, lift, reduced]);
  useToastAbove(front && footer ? foot : 0);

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
      const far = e.translationY > height.get() / 3 && e.velocityY > -500;
      if (!e.canceled && (far || e.velocityY >= 500))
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

  const maxHeight = Math.min(screen * 0.9, screen - covered - insets.top);
  const cramped = maxHeight - head - foot - gap < ROOM;
  const under = footer && (
    <View
      testID="foot"
      style={[styles.foot, { borderColor: colors.line, paddingBottom: insets.bottom + 18 }]}
      onLayout={(e) => setFoot(e.nativeEvent.layout.height)}
    >
      {footer}
    </View>
  );

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents={shown ? "auto" : "none"}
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
        style={[styles.sheet, { maxHeight }, sheet.tall && { height: maxHeight }, moving]}
      >
        <View style={[styles.background, { backgroundColor: colors.bg }]} />
        <GestureDetector gesture={swipe}>
          <View
            testID="head"
            collapsable={false}
            style={styles.top}
            onLayout={(e) => setHead(e.nativeEvent.layout.height)}
          >
            {sheet.onBack && (
              <Press label="Back" onPress={goBack} hitSlop={TOUCH_SLOP} style={styles.back}>
                <Icon name="chevron-left" />
              </Press>
            )}
            <Text
              ref={heading}
              accessibilityRole="header"
              style={[styles.title, { color: colors.ink }]}
            >
              {title}
            </Text>
            <Press
              label="Close"
              onPress={close}
              hitSlop={TOUCH_SLOP}
              style={styles.close}
              scale={0.88}
            >
              <Icon name="x" />
            </Press>
          </View>
        </GestureDetector>
        <ScrollView
          {...(sheet.scroll && { ref: sheet.scroll })}
          {...(sheet.onScrollLayout && { onLayout: sheet.onScrollLayout })}
          keyboardShouldPersistTaps="handled"
          style={[styles.scroll, sheet.tall && styles.grow, { marginBottom: gap }]}
        >
          <View style={[styles.content, { paddingBottom: 16 + (footer ? 0 : bottom) }]}>
            {children}
          </View>
          {cramped && under}
        </ScrollView>
        {!cramped && under}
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
  back: {
    width: SIZE.touch,
    minHeight: SIZE.touch,
    marginLeft: -12,
    marginRight: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  close: {
    minWidth: SIZE.touch,
    minHeight: SIZE.touch,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  grow: { flexGrow: 1 },
  content: { paddingHorizontal: SIZE.gutter },
  foot: { gap: 10, paddingTop: 12, paddingHorizontal: SIZE.gutter, borderTopWidth: 1 },
});
