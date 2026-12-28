import { useEffect, useState } from "react";
import { Keyboard } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** How much of the screen the keyboard covers from the bottom, 0 without one. */
export function useKeyboard(): number {
  const { bottom } = useSafeAreaInsets();
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const up = Keyboard.addListener("keyboardDidShow", (e) => setHeight(e.endCoordinates.height));
    const down = Keyboard.addListener("keyboardDidHide", () => setHeight(0));
    return () => {
      up.remove();
      down.remove();
    };
  }, []);
  // Android reports it without the navigation bar, which lies behind it.
  return height && height + bottom;
}
