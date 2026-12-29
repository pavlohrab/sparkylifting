/** After a row moves, the list of a builder scrolls along, so the button stays under the finger. */
import { type ComponentRef, type RefObject, useLayoutEffect, useRef, useState } from "react";
import { type ScrollView, useWindowDimensions } from "react-native";

const NO_ROOM = { paddingTop: 0, minHeight: 0 };

export function useFollow(
  scroll: RefObject<ComponentRef<typeof ScrollView> | null>,
  /** What is drawn. It scrolls once that has changed. */
  rows: unknown,
) {
  const scrolled = useRef(0);
  /** Where the list goes with a row that just moved. */
  const follow = useRef<number | null>(null);
  /** Room for that at the ends of the list, until a row is opened, closed or removed. */
  const [room, setRoom] = useState(NO_ROOM);
  const screen = useWindowDimensions().height;

  useLayoutEffect(() => {
    if (follow.current === null) return;
    scrolled.current = follow.current;
    follow.current = null;
    scroll.current?.scrollTo({ y: scrolled.current, animated: false });
  }, [rows, scroll]);

  return {
    room,
    /** How far the list is scrolled. */
    offset: () => scrolled.current,
    scrollTo: (y: number) => scroll.current?.scrollTo({ y, animated: false }),
    onScroll: (y: number) => {
      scrolled.current = y;
    },
    /** The open row is `moved` lower than before, or higher when it is less than 0. */
    move: (moved: number) => {
      const y = scrolled.current - room.paddingTop + moved;
      follow.current = Math.max(0, y);
      setRoom({ paddingTop: Math.max(0, -y), minHeight: screen + follow.current });
    },
    reset: () => setRoom(NO_ROOM),
  };
}
