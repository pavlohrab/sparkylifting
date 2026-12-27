import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  type BottomSheetBackgroundProps,
  BottomSheetModal,
  BottomSheetScrollView,
  useBottomSheet,
} from "@gorhom/bottom-sheet";
import {
  type ComponentRef,
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  AccessibilityInfo,
  BackHandler,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useAnimatedReaction, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { FONT, SHEET_SPRING, SIZE, useTheme } from "../theme";
import { Icon } from "./Icon";
import { Press } from "./Press";
import { useToastAbove } from "./Toast";

type SheetProps = {
  title: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
};

const Behind = createContext<((by: 1 | -1) => void) | null>(null);

/** Around the screens, inside BottomSheetModalProvider. A screen reader skips them behind a sheet. */
export function BehindSheet({ children }: { children: ReactNode }) {
  const [sheets, setSheets] = useState(0);
  const count = useCallback((by: 1 | -1) => setSheets((n) => n + by), []);
  return (
    <Behind.Provider value={count}>
      <View
        style={styles.behind}
        importantForAccessibility={sheets > 0 ? "no-hide-descendants" : "auto"}
      >
        {children}
      </View>
    </Behind.Provider>
  );
}

/** It stays until the library says that it is gone, and shows what it had while it was open. */
export function Sheet(p: SheetProps) {
  const [round, setRound] = useState(0);
  const [wasOpen, setWasOpen] = useState(false);
  const [last, setLast] = useState(p);
  if (p.open !== wasOpen) {
    setWasOpen(p.open);
    if (p.open && round === 0) setRound(1);
  }
  if (p.open && last !== p) setLast(p);
  if (round === 0) return null;
  return (
    <OpenSheet
      key={round}
      {...(p.open ? p : last)}
      open={p.open}
      onClose={p.onClose}
      onGone={(again) => setRound(again ? round + 1 : 0)}
    />
  );
}

/** One opening. Opened again while it leaves, the next one starts when this one is gone. */
function OpenSheet({
  title,
  open,
  onClose,
  onGone,
  children,
  footer,
}: SheetProps & { onGone: (again: boolean) => void }) {
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [top, setTop] = useState(0);
  const [foot, setFoot] = useState(0);
  const heading = useRef<ComponentRef<typeof Text>>(null);
  const attached = useRef<BottomSheetModal>(null);
  const modal = useRef<BottomSheetModal>(null);

  const latest = useRef({ onClose, onGone });
  const wanted = useRef(true);
  const told = useRef(false);
  const seen = useRef(false);
  const leaving = useRef(false);
  const focused = useRef(false);
  useLayoutEffect(() => {
    latest.current = { onClose, onGone };
    // The library can still draw it after this is unmounted, and then we have to dismiss it.
    if (attached.current) modal.current = attached.current;
  });

  const close = () => {
    if (told.current || !wanted.current) return;
    told.current = true;
    latest.current.onClose();
  };
  const leave = useCallback(() => {
    leaving.current = true;
    modal.current?.dismiss({ duration: 200 });
  }, []);
  // A dismiss before the first move is lost, and one that a finger catches springs back.
  const onRise = useCallback(
    (full: boolean) => {
      seen.current = true;
      if (leaving.current ? full : !wanted.current) leave();
      if (!full || focused.current || !wanted.current || !heading.current) return;
      focused.current = true;
      AccessibilityInfo.sendAccessibilityEvent(heading.current, "focus");
    },
    [leave],
  );
  const onDismiss = () => {
    latest.current.onGone(leaving.current && wanted.current);
    if (!leaving.current) close();
  };

  useEffect(() => {
    wanted.current = open;
    if (open) told.current = false;
    else if (seen.current && !leaving.current) leave();
  }, [open, leave]);
  useEffect(() => {
    attached.current?.present();
    return () => {
      wanted.current = false;
    };
  }, []);
  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    return () => back.remove();
  }, []);
  const behind = useContext(Behind);
  useEffect(() => {
    behind?.(1);
    return () => behind?.(-1);
  }, [behind]);
  useToastAbove(open && footer ? foot : 0);

  const touch = open ? "auto" : "none";
  return (
    <BottomSheetModal
      ref={attached}
      stackBehavior="push"
      animateOnMount={!reduced}
      animationConfigs={SHEET_SPRING}
      maxDynamicContentSize={height * 0.9}
      keyboardBlurBehavior="restore"
      onDismiss={onDismiss}
      handleComponent={null}
      backdropComponent={Backdrop}
      backgroundComponent={Background}
      accessible={false}
      accessibilityRole={null}
      accessibilityLabel={null}
    >
      <Rise onRise={onRise} />
      <View
        style={[styles.top, { backgroundColor: colors.bg }]}
        onLayout={(e) => setTop(e.nativeEvent.layout.height)}
      >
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
      {/* The library sizes the sheet by this content, so it also runs under the title and footer. */}
      <BottomSheetScrollView
        pointerEvents={touch}
        keyboardShouldPersistTaps="handled"
        style={{ marginTop: -top, marginBottom: -foot }}
        contentContainerStyle={{
          paddingTop: top,
          paddingBottom: footer ? foot + 16 : bottom + 16,
          paddingHorizontal: SIZE.gutter,
        }}
      >
        {children}
      </BottomSheetScrollView>
      {footer && (
        <View
          testID="foot"
          pointerEvents={touch}
          style={[
            styles.foot,
            { backgroundColor: colors.bg, borderColor: colors.line, paddingBottom: bottom + 18 },
          ]}
          onLayout={(e) => setFoot(e.nativeEvent.layout.height)}
        >
          {footer}
        </View>
      )}
    </BottomSheetModal>
  );
}

/** Says when the sheet leaves the bottom, and when it is fully up. */
function Rise({ onRise }: { onRise: (full: boolean) => void }) {
  const { animatedIndex } = useBottomSheet();
  useAnimatedReaction(
    () => (animatedIndex.value >= 0 ? 2 : animatedIndex.value > -1 ? 1 : 0),
    (now, before) => {
      if (now !== before && now > 0) scheduleOnRN(onRise, now === 2);
    },
  );
  return null;
}

function Backdrop(p: BottomSheetBackdropProps) {
  const { colors } = useTheme();
  return (
    <BottomSheetBackdrop
      {...p}
      appearsOnIndex={0}
      disappearsOnIndex={-1}
      opacity={1}
      style={[p.style, { backgroundColor: colors.shade }]}
      accessible={false}
    />
  );
}

/** It goes on below the screen, for when the spring lifts the sheet too far. */
function Background({ style, pointerEvents }: BottomSheetBackgroundProps) {
  const { colors } = useTheme();
  return (
    <View
      pointerEvents={pointerEvents}
      style={[style, styles.background, { backgroundColor: colors.bg }]}
    />
  );
}

const styles = StyleSheet.create({
  behind: { flex: 1 },
  background: {
    bottom: -200,
    borderTopLeftRadius: SIZE.sheetRadius,
    borderTopRightRadius: SIZE.sheetRadius,
  },
  top: {
    zIndex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 14,
    paddingBottom: 4,
    paddingLeft: SIZE.gutter,
    paddingRight: 8,
    borderTopLeftRadius: SIZE.sheetRadius,
    borderTopRightRadius: SIZE.sheetRadius,
  },
  title: { flex: 1, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  close: {
    minWidth: SIZE.touch,
    minHeight: SIZE.touch,
    alignItems: "center",
    justifyContent: "center",
  },
  foot: { zIndex: 1, gap: 10, paddingTop: 12, paddingHorizontal: SIZE.gutter, borderTopWidth: 1 },
});
