/**
 * On Train, from the day after a pain: does it still hurt? A pain only ends with the person's
 * answer. An injury isn't asked about, because it has its own end.
 */
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useRef, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import type { Muscle } from "../catalog/types";
import { momentOf, partOf } from "../core/body";
import { addLog } from "../log";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { useToast } from "../ui/Toast";
import { useRunning } from "./useRunning";

const failed = (what: string, error: unknown) =>
  addLog(`[Lifting] Could not ${what}: ${error}`, "ERROR");

function questionOf(muscles: Muscle[]): string {
  const names = [...new Set(muscles.map(partOf))];
  const does = names.length === 1 && !names[0]!.endsWith("s");
  const listed = [names.slice(0, -1).join(", "), names.at(-1)].filter(Boolean).join(" and ");
  return `${does ? "Does" : "Do"} your ${listed} still hurt?`;
}

type Props = {
  /** A pain was closed or opened again here, and the rest of the screen reads anew. */
  onChange?: () => void;
  /** An answer is taken, so the card goes and what is below it moves up. */
  onAnswer?: () => void;
};

export function StillHurts({ onChange, onAnswer }: Props) {
  const { colors } = useTheme();
  const { body } = useServices();
  const { show } = useToast();
  const running = !!useRunning();
  const [muscles, setMuscles] = useState<Muscle[]>([]);
  const busy = useRef(false);
  const last = useRef(0);

  /** The muscles to ask about: what hurt before today, unless it was answered today. */
  const toAsk = useCallback(
    async (today: string): Promise<Muscle[]> => {
      const [{ marks }, answered] = await Promise.all([body.read(today), body.lastAnswer()]);
      if (answered === today) return [];
      const old = marks.filter(({ kind, from }) => kind === "hurt" && from.day < today);
      // "It hurts" of today is "Yes, still"
      const said = await Promise.all(old.map(({ muscle }) => body.lastSaid(muscle)));
      return old.filter((_, i) => said[i] !== today).map(({ muscle }) => muscle);
    },
    [body],
  );
  const refresh = useCallback(async () => {
    const now = ++last.current;
    try {
      const next = await toAsk(momentOf(new Date()).day);
      if (now === last.current) setMuscles(next);
    } catch (error) {
      failed("read what still hurts", error);
    }
  }, [toAsk]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      // The phone can wake the next morning with Train still open
      const change = AppState.addEventListener("change", (state) => {
        if (state === "active") void refresh();
      });
      return () => change.remove();
    }, [refresh]),
  );

  /** One answer at a time, so two quick taps give one. */
  const answer = async (work: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await work();
    } catch (error) {
      failed("save the answer about a pain", error);
      show("That couldn’t be saved. Try again.");
    }
    onAnswer?.();
    await refresh();
    busy.current = false;
  };
  const still = () =>
    answer(async () => {
      await body.stillHurts(momentOf(new Date()).day);
      show("We keep leaving it out");
    });
  const gone = () =>
    answer(async () => {
      const now = momentOf(new Date());
      // As it is now: a pain that was marked today wasn't asked about
      const open = await toAsk(now.day);
      const closed = muscles.filter((muscle) => open.includes(muscle));
      if (!closed.length) return;
      const done = await body.unmark(closed, now);
      onChange?.();
      const undo = async () => {
        try {
          await done.undo();
        } catch (error) {
          failed("open the pain again", error);
          show("That couldn’t be undone. Mark it again in Your body, under Progress.");
        }
        onChange?.();
        await refresh();
      };
      show("Good. The first time back is lighter", { undo: () => void undo() });
    });

  if (running || !muscles.length) return null;
  return (
    <View style={[styles.card, { backgroundColor: colors.soft }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
        {questionOf(muscles)}
      </Text>
      <Text style={[styles.sub, { color: colors.ink2 }]}>
        We leave out what loads it until it is gone.
      </Text>
      <Button kind="soft" label="Yes, still" onPress={() => void still()} />
      <Button kind="main" label="No, it is gone" onPress={() => void gone()} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, gap: 8, marginBottom: 20, borderRadius: SIZE.buttonRadius },
  title: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
