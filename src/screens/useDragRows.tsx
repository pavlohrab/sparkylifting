/** The rows of a builder, dragged by the handle at each of them. */
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Keyboard, StyleSheet, useWindowDimensions, View } from "react-native";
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
  /**
   * How far earlier drags moved the row. It is drawn this much lower and laid out this much higher.
   * So nothing is taken back at the drop, where the new order would be seen first with the old
   * moves.
   */
  base: number;
  /** How far the row is drawn from where it is, while another one is dragged. */
  shift: number;
  /** The same of the dragged one. It changes without a new drawing of the screen. */
  finger: SharedValue<number>;
  lifted: boolean;
  /** Its new place is drawn without a move, because it is there already. */
  still: boolean;
  /** The finger is `dy` lower than where it touched the handle. */
  onStart: (dy: number) => void;
  onMove: (dy: number, y: number) => void;
  onEnd: (canceled: boolean) => void;
};

type Held = {
  index: number;
  rows: () => DragRow[];
  keys: string[];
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
  keys: string[];
  /** Closes it. */
  onStart: () => void;
  /** The old places of the rows, in their new order. Only when it changed. */
  onDrop: (order: number[]) => void;
};

function useScreenReader(): boolean {
  const [isOn, setOn] = useState(false);
  useEffect(() => {
    // Without an answer the rows are drawn as for everybody
    AccessibilityInfo.isScreenReaderEnabled().then(setOn, () => {});
    const listener = AccessibilityInfo.addEventListener("screenReaderChanged", setOn);
    return () => listener.remove();
  }, []);
  return isOn;
}

export function useDragRows(follow: ReturnType<typeof useFollow>) {
  const [drawn, setDrawn] = useState<{ shifts: number[]; lifted: number[] } | "dropped" | null>(
    null,
  );
  const [bases, setBases] = useState<Record<string, number>>({});
  const isRead = useScreenReader();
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
    look: (index: number, key: string) => {
      const air = drawn === "dropped" ? null : drawn;
      return {
        // A screen reader goes by where the rows are laid out, so for it they are laid out in order
        base: isRead ? 0 : (bases[key] ?? 0),
        shift: air?.shifts[index] ?? 0,
        finger,
        lifted: !!air?.lifted.includes(index),
        still: drawn !== null,
      };
    },
    start: (row: RowToDrag, dy: number) => {
      if (held.current) return;
      const rows = row.rows();
      const first = dragRows(rows, row.index, 0).lifted[0];
      if (first === undefined) return;
      const top = rows.slice(0, first).reduce((sum, { height }) => sum + height, 0);
      const scrolled = follow.offset() - follow.room.paddingTop;
      Keyboard.dismiss();
      row.onStart();
      const timer = setInterval(roll, FRAME);
      held.current = { ...row, top, scrolled, dy, y: screen / 2, timer };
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
      const { order, places } = dragRows(now.rows(), now.index, wanted(now));
      const isMoved = !canceled && order.some((from, at) => from !== at);
      stop();
      setDrawn("dropped");
      if (!isMoved) return;
      setBases((old) =>
        Object.fromEntries(now.keys.map((key, at) => [key, (old[key] ?? 0) + places[at]!])),
      );
      now.onDrop(order);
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
  const touched = useRef(0);
  /** The way until it was taken, which `translationY` leaves out. */
  const before = useRef(0);
  const pan = usePanGesture({
    testID: `drag ${p.name}`,
    runOnJS: true,
    minDistance: 0,
    onBegin: (e) => {
      touched.current = e.absoluteY;
    },
    onActivate: (e) => {
      before.current = e.absoluteY - touched.current - e.translationY;
      p.drag.onStart(before.current + e.translationY);
    },
    onUpdate: (e) => p.drag.onMove(before.current + e.translationY, e.absoluteY),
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
