import { Fragment, useCallback, useEffect, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { addLog } from "./log";
import { openFile } from "./services/store/openFile";
import { StoreTooNewError } from "./services/store/openStore";
import type { LocalStore } from "./services/store/storeTypes";
import { FONT, SIZE, useTheme } from "./theme";

const TOO_NEW = "Update SparkyLifting to open your workouts.";
const NOT_OPENED = "Your workouts didn't open. Close SparkyLifting and open it again.";

/** `count` is 1 for the first store since the app started, and one more for every later one. */
type Opened = { store: LocalStore; count: number };

/** Opens the store before anything else is drawn. */
export function StoreGate(p: {
  /** `again`: a new store on the same file. */
  open?: (again?: boolean) => Promise<LocalStore>;
  /** `openAgain` makes everything that is drawn here new. It never throws. */
  children: (store: LocalStore, openAgain: () => Promise<void>, count: number) => ReactNode;
}): ReactElement | null {
  // The first `open`, so a new function doesn't open the file again.
  const [open] = useState(() => p.open ?? openFile);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const show = useCallback(
    (opening: Promise<LocalStore>) =>
      opening.then(
        (store) => setOpened((before) => ({ store, count: (before?.count ?? 0) + 1 })),
        (error: unknown) => {
          const tooNew = error instanceof StoreTooNewError;
          if (!tooNew) addLog(`[Lifting] The store did not open: ${error}`, "ERROR");
          setOpened(null);
          setProblem(tooNew ? TOO_NEW : NOT_OPENED);
        },
      ),
    [],
  );
  const openAgain = useCallback(() => show(open(true)), [open, show]);
  useEffect(() => void show(open()), [open, show]);

  if (opened) {
    const { store, count } = opened;
    return <Fragment key={count}>{p.children(store, openAgain, count)}</Fragment>;
  }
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
