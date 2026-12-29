import { useIsFocused } from "@react-navigation/native";
import { type ComponentRef, useEffect, useEffectEvent, useRef, useState } from "react";
import { BackHandler, type ScrollView, type View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { isHelp } from "../core/assisted";
import { stepped } from "../core/loads";
import { changeSet, type LiveSet } from "../core/running";
import { addLog } from "../log";
import type { Effort } from "../services/settingsTypes";
import { useServices } from "../services/types";
import type { Running } from "../services/workoutTypes";
import { type Key, MOST, NumberPad, typed } from "../ui/NumberPad";
import type { Field } from "../ui/SetRow";
import type { Typing } from "../ui/SetTable";
import { EffortRow } from "./EffortRow";

/** `text` is `null` until something is typed, and the set says the number then. */
type Cursor = {
  setId: string;
  field: Field;
  text: string | null;
  /** The weights of the sets when the field was opened. */
  was: Record<string, number>;
};

/** The number pad of the workout: which field it types into, and the list that keeps it in view. */
export function useSetPad(running: Running | null, onTick: (set: LiveSet) => void) {
  const { workout } = useServices();
  const reduced = useReducedMotion();
  const focused = useIsFocused();
  const [cursor, setCursor] = useState<Cursor | null>(null);
  const { settings } = useServices();
  const [effort, setEffort] = useState<Effort>("off");
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const content = useRef<ComponentRef<typeof View>>(null);
  const row = useRef<ComponentRef<typeof View>>(null);
  const height = useRef(0);

  const exercise = running?.session.exercises.find((e) =>
    e.sets.some((s) => s.id === cursor?.setId),
  );
  const set = exercise?.sets.find((s) => s.id === cursor?.setId);
  const hide = () => setCursor(null);
  useEffect(() => {
    if (!focused) return;
    settings.training().then(
      (training) => setEffort(training.effort),
      (error: unknown) => addLog(`[Lifting] Could not read the effort setting: ${error}`, "ERROR"),
    );
  }, [focused, settings]);

  /** The open set goes to the middle of what is left of the list. */
  const keepInView = () => {
    const inside = content.current;
    if (!inside) return;
    row.current?.measureLayout?.(inside, (_x, y, _width, tall) => {
      const to = Math.max(0, y - (height.current - tall) / 2);
      scroll.current?.scrollTo({ y: to, animated: !reduced });
    });
  };
  const show = useEffectEvent(keepInView);
  useEffect(() => show(), [cursor?.setId]);

  const open = cursor !== null;
  useEffect(() => {
    if (!open || !focused) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      setCursor(null);
      return true;
    });
    return () => back.remove();
  }, [open, focused]);

  const typing: Typing = {
    cell: cursor,
    onCell: ({ id }, field) => {
      const all = running?.session.exercises.flatMap((e) => e.sets) ?? [];
      const was = Object.fromEntries(all.map((one) => [one.id, one.kg]));
      setCursor({ setId: id, field, text: null, was });
    },
    rowRef: row,
  };

  let pad = null;
  if (cursor && exercise && set) {
    const { setId, field, text, was } = cursor;
    const kg = field === "kg";
    const amount = exercise.timed ? "seconds" : "reps";
    const stored = kg ? `${set.kg || ""}` : `${set[amount] ?? ""}`;

    /**
     * A weight also goes to the open sets after it, warm-ups apart. From a ticked set it goes only
     * to those that held its weight, so another or a lighter one stays.
     */
    const write = (value: string) =>
      void workout.change((r) => {
        const sets = r.session.exercises.flatMap((e) =>
          e.entryId === exercise.entryId ? e.sets : [],
        );
        const at = sets.findIndex((s) => s.id === setId);
        const now = sets[at];
        if (!now) return r;
        const later = sets.slice(at + 1);
        const held = (s: LiveSet) => was[s.id] ?? s.kg;
        const also = kg
          ? later.filter(
              (s) =>
                s.completedAt === null &&
                s.warmup === now.warmup &&
                (now.completedAt === null || held(s) === held(now)),
            )
          : [];
        const number = value === "" ? null : Number(value);
        // A weight of 0 isn't known
        const to = kg ? { kg: number ?? 0 } : { [amount]: number };
        const session = [now, ...also].reduce((s, one) => {
          // An erased weight isn't passed on, so the later sets get theirs back
          const back = kg && !number && one !== now;
          const next = back ? { kg: was[one.id] ?? one.kg } : to;
          return changeSet(s, one.id, { ...next, typed: true });
        }, r.session);
        return { ...r, session };
      });

    const onKey = (key: Key) => {
      const next = typed(text, key, stored);
      setCursor({ ...cursor, text: next });
      write(next);
    };
    const onStep = (direction: 1 | -1) => {
      if (kg ? exercise.stepKg === 0 : stored === "" && direction < 0) return;
      const e = { catalogId: exercise.key, stepKg: exercise.stepKg };
      const from = Number(stored);
      const next = kg ? stepped(e, from, direction) : Math.max(0, from + direction);
      setCursor({ ...cursor, text: null });
      // Less on a weight that isn't known leaves it so
      if (kg && next === 0) return;
      write(`${Math.min(MOST, next)}`);
    };
    const onNext = () => {
      if (kg) return setCursor({ ...cursor, field: "amount", text: null });
      if (set.completedAt === null) onTick(set);
      hide();
    };

    const help = isHelp(exercise.key);
    const what = kg ? (help ? "kg of help" : "Weight") : exercise.timed ? "Seconds" : "Reps";
    const place = exercise.sets.filter((s) => !s.warmup).indexOf(set) + 1;
    pad = (
      <NumberPad
        title={`${what}, ${set.warmup ? "warm-up" : `set ${place}`}`}
        decimal={kg}
        nextLabel={kg ? "Next" : "Set done"}
        onKey={onKey}
        onStep={onStep}
        onNext={onNext}
        onHide={hide}
        above={
          !kg &&
          !exercise.timed &&
          !set.warmup &&
          effort !== "off" && (
            <EffortRow
              effort={effort}
              set={set}
              onChange={(to) =>
                void workout.change((r) => ({
                  ...r,
                  session: changeSet(r.session, setId, to),
                }))
              }
            />
          )
        }
      />
    );
  }

  return {
    typing,
    pad,
    hide,
    list: {
      ref: scroll,
      onLayout: (e: { nativeEvent: { layout: { height: number } } }) => {
        height.current = e.nativeEvent.layout.height;
        keepInView();
      },
    },
    content,
  };
}
