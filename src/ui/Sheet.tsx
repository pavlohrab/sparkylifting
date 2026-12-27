import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  type BottomSheetBackgroundProps,
  BottomSheetModal,
  BottomSheetScrollView,
} from "@gorhom/bottom-sheet";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { BackHandler, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FONT, SIZE, SPRING, useTheme } from "../theme";
import { Icon } from "./Icon";
import { Press } from "./Press";

type SheetProps = {
  title: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
};

export function Sheet(p: SheetProps) {
  return p.open ? <OpenSheet {...p} /> : null;
}

/** Once it is unmounted, the library slides it out on its own. */
function OpenSheet({ title, onClose, children, footer }: SheetProps) {
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const sheet = useRef<BottomSheetModal>(null);
  const [top, setTop] = useState(0);
  const [foot, setFoot] = useState(0);

  const latest = useRef(onClose);
  useEffect(() => {
    latest.current = onClose;
  });
  // The library reports the start and the end of a swipe, also after we closed.
  const left = useRef(false);
  const close = () => {
    if (!left.current) latest.current();
  };
  const leave = () => {
    close();
    left.current = true;
  };

  useEffect(() => {
    left.current = false;
    sheet.current?.present();
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      latest.current();
      return true;
    });
    return () => {
      left.current = true;
      back.remove();
    };
  }, []);

  return (
    <BottomSheetModal
      ref={sheet}
      stackBehavior="push"
      animateOnMount={!reduced}
      animationConfigs={SPRING}
      maxDynamicContentSize={height * 0.9}
      onAnimate={(_, to) => {
        if (to === -1) leave();
      }}
      onDismiss={leave}
      handleComponent={null}
      backdropComponent={Backdrop}
      backgroundComponent={Background}
      accessible={false}
      accessibilityRole={null}
      accessibilityLabel={null}
    >
      <View
        style={[styles.top, { backgroundColor: colors.bg }]}
        onLayout={(e) => setTop(e.nativeEvent.layout.height)}
      >
        <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
          {title}
        </Text>
        <Press label="Close" onPress={close} style={styles.close} scale={0.88}>
          <Icon name="x" />
        </Press>
      </View>
      {/* The library sizes the sheet by this content, so it also runs under the title and footer. */}
      <BottomSheetScrollView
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
