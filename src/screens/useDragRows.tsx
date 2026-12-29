/** The rows of a builder, dragged by the handle at each of them. */
import { useEffect, useRef, useState } from "react";
import { Keyboard, StyleSheet, useWindowDimensions, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { type SharedValue, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type DragRow, dragRows } from "../core/reorder";
import { SIZE } from "../theme";
import { Icon } from "../ui/Icon";
import type { useFollow } from "./useFollow";

/** This near the top or bottom of the screen, the list goes on by itself. */
const EDGE = 96;
/** How far it goes each frame. */
const STEP = 8;
const FRAME = 16;

export type RowDrag = {
  /** How far the row is drawn from where it is, while another one is dragged. */
  shift: number;
  /** The same of the dragged one. It changes without a new drawing of the screen. */
  finger: SharedValue<number>;
  lifted: boolean;
  /** A row is in the air, and this one makes room. */
  making: boolean;
  /** Its new place is drawn without a move, because it is there already. */
  still: boolean;
  onStart: () => void;
  onMove: (dy: number, y: number) => void;
  onEnd: (canceled: boolean) => void;
};

type Held = {
  index: number;
  rows: () => DragRow[];
  onDrop: (order: number[]) => void;
  /** Of what is dragged, and of the list, as the finger took it. */
  top: number;
  scrolled: number;
  dy: number;
  y: number;
  timer: ReturnType<typeof setInterval>;
};

export type RowToDrag = {
  index: number;
  /** As they are now. */
  rows: () => DragRow[];
  /** Closes what is open. */
  onStart: () => void;
  /** The old places of the rows, in their new order. Only when it changed. */
  onDrop: (order: number[]) => void;
};

export function useDragRows(follow: ReturnType<typeof useFollow>) {
  const [drawn, setDrawn] = useState<{ shifts: number[]; lifted: number[] } | "dropped" | null>(
    null,
  );
  const held = useRef<Held | null>(null);
  const finger = useSharedValue(0);
  const screen = useWindowDimensions().height;
  const insets = useSafeAreaInsets();

  const wanted = ({ top, dy, scrolled }: Held) => top + dy + follow.offset() - scrolled;
  const draw = () => {
    const now = held.current;
    if (!now) return;
    const { shifts, lifted } = dragRows(now.rows(), now.index, wanted(now));
    finger.set(shifts[lifted[0]!] ?? 0);
    const next = { shifts: shifts.map((shift, at) => (lifted.includes(at) ? 0 : shift)), lifted };
    setDrawn((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
  };
  const roll = () => {
    const now = held.current;
    if (!now) return;
    const up = now.y < insets.top + EDGE;
    if (!up && now.y <= screen - insets.bottom - EDGE) return;
    // Only for a finger that went that way. The last row is often near the edge.
    if (up ? now.dy >= 0 : now.dy <= 0) return;
    // Not on past the ends of the rows
    const want = wanted(now);
    const { top } = dragRows(now.rows(), now.index, want);
    if (up ? want < top : want > top) return;
    follow.scrollTo(Math.max(0, follow.offset() + (up ? -STEP : STEP)));
    draw();
  };
  const stop = () => {
    if (held.current) clearInterval(held.current.timer);
    held.current = null;
  };
  useEffect(() => stop, []);

  return {
    /** A row is in the air. */
    active: drawn !== null && drawn !== "dropped",
    onScroll: draw,
    /** A row has a new height or place. */
    onPlace: draw,
    /**
     * Before a row is opened, removed or moved another way, so that it moves as usual. It ends a
     * drag, because its places are those of the old list.
     */
    rest: () => {
      stop();
      setDrawn(null);
    },
    /** How a row is drawn. */
    look: (index: number) => {
      const air = drawn === "dropped" ? null : drawn;
      return {
        shift: air?.shifts[index] ?? 0,
        finger,
        lifted: !!air?.lifted.includes(index),
        making: !!air,
        still: drawn !== null,
      };
    },
    start: (row: RowToDrag) => {
      if (held.current) return;
      const rows = row.rows();
      const first = dragRows(rows, row.index, 0).lifted[0];
      if (first === undefined) return;
      const top = rows.slice(0, first).reduce((sum, { height }) => sum + height, 0);
      const scrolled = follow.offset() - follow.room.paddingTop;
      Keyboard.dismiss();
      row.onStart();
      const timer = setInterval(roll, FRAME);
      held.current = { ...row, top, scrolled, dy: 0, y: screen / 2, timer };
      draw();
    },
    move: (index: number, dy: number, y: number) => {
      if (held.current?.index !== index) return;
      Object.assign(held.current, { dy, y });
      draw();
    },
    end: (index: number, canceled: boolean) => {
      const now = held.current;
      if (now?.index !== index) return;
      const { order } = dragRows(now.rows(), now.index, wanted(now));
      stop();
      setDrawn("dropped");
      if (!canceled && order.some((from, at) => from !== at)) now.onDrop(order);
    },
  };
}

/** Takes the finger at once. The list scrolls everywhere else as before. */
export function DragHandle(p: {
  name: string;
  drag: RowDrag;
  /** For those who can't drag. `null` when the row can't go there. */
  onUp: (() => void) | null;
  onDown: (() => void) | null;
}) {
  const pan = usePanGesture({
    testID: `drag ${p.name}`,
    runOnJS: true,
    minDistance: 0,
    onActivate: () => p.drag.onStart(),
    onUpdate: (e) => p.drag.onMove(e.translationY, e.absoluteY),
    onFinalize: (e) => p.drag.onEnd(e.canceled),
  });
  return (
    <GestureDetector gesture={pan}>
      <View
        accessible
        accessibilityLabel={`Move ${p.name}`}
        accessibilityActions={[
          ...(p.onUp ? [{ name: "up", label: "Move up" }] : []),
          ...(p.onDown ? [{ name: "down", label: "Move down" }] : []),
        ]}
        onAccessibilityAction={({ nativeEvent }) =>
          (nativeEvent.actionName === "up" ? p.onUp : p.onDown)?.()
        }
        style={styles.handle}
      >
        <Icon name="grip-vertical" />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  handle: {
    width: SIZE.touch,
    height: SIZE.touch,
    marginLeft: -8,
    marginRight: -12,
    alignItems: "center",
    justifyContent: "center",
  },
});
