import { useEffect, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { addLog } from "./log";
import { openFile } from "./services/store/openFile";
import { StoreTooNewError } from "./services/store/openStore";
import type { LocalStore } from "./services/store/storeTypes";
import { FONT, SIZE, useTheme } from "./theme";

const TOO_NEW = "Update SparkyLifting to open your workouts.";
const NOT_OPENED = "Your workouts didn't open. Close SparkyLifting and open it again.";

/** Opens the store before anything else is drawn. */
export function StoreGate(p: {
  open?: () => Promise<LocalStore>;
  children: (store: LocalStore) => ReactNode;
}): ReactElement | null {
  // The first `open`, so a new function doesn't open the file again.
  const [open] = useState(() => p.open ?? openFile);
  const [store, setStore] = useState<LocalStore | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    open().then(setStore, (error: unknown) => {
      const tooNew = error instanceof StoreTooNewError;
      if (!tooNew) addLog(`[Lifting] The store did not open: ${error}`, "ERROR");
      setProblem(tooNew ? TOO_NEW : NOT_OPENED);
    });
  }, [open]);

  if (store) return <>{p.children(store)}</>;
  return problem === null ? null : <StoreProblem text={problem} />;
}

/** In place of the app. */
export function StoreProblem({ text = NOT_OPENED }: { text?: string }): ReactElement {
  const { colors } = useTheme();
  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]}>
      <Text style={[styles.text, { color: colors.ink }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", justifyContent: "center", padding: SIZE.gutter },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text, textAlign: "center" },
});
