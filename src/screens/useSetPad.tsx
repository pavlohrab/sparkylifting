import { useIsFocused } from "@react-navigation/native";
import { type ComponentRef, useEffect, useEffectEvent, useRef, useState } from "react";
import { BackHandler, type ScrollView, type View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { isHelp } from "../core/assisted";
import { stepped } from "../core/loads";
import { changeSet, type LiveSet } from "../core/running";
import { isSaidEach } from "../core/volume";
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
  was: Record<string, Pick<LiveSet, "kg" | "kgTyped">>;
};

/**
 * What every number pad has: the field it types into, the list that keeps that row in view, and
 * Back that closes it. `id` says which row the field is in.
 */
export function usePad<C>(id: (cursor: C) => string) {
  const reduced = useReducedMotion();
  const focused = useIsFocused();
  const [cursor, setCursor] = useState<C | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const content = useRef<ComponentRef<typeof View>>(null);
  const row = useRef<ComponentRef<typeof View>>(null);
  const height = useRef(0);
  const at = cursor === null ? null : id(cursor);
  const hide = () => setCursor(null);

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
  useEffect(() => show(), [at]);

  const open = cursor !== null;
  useEffect(() => {
    if (!open || !focused) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      setCursor(null);
      return true;
    });
    return () => back.remove();
  }, [open, focused]);

  return {
    cursor,
    setCursor,
    hide,
    row,
    list: {
      ref: scroll,
      onLayout: (e: { nativeEvent: { layout: { height: number } } }) => {
        height.current = e.nativeEvent.layout.height;
        keepInView();
        // Without animations the jump comes before the list has its new height, so once more
        requestAnimationFrame(keepInView);
      },
    },
    content,
  };
}

/** The number pad of the workout: which field it types into, and the list that keeps it in view. */
export function useSetPad(running: Running | null, onTick: (set: LiveSet) => void) {
  const { workout, settings } = useServices();
  const focused = useIsFocused();
  const [effort, setEffort] = useState<Effort>("off");
  const { cursor, setCursor, hide, row, list, content } = usePad<Cursor>((c) => c.setId);
  useEffect(() => {
    if (!focused) return;
    settings.training().then(
      (training) => setEffort(training.effort),
      (error: unknown) => addLog(`[Lifting] Could not read the effort setting: ${error}`, "ERROR"),
    );
  }, [focused, settings]);

  const exercise = running?.session.exercises.find((e) =>
    e.sets.some((s) => s.id === cursor?.setId),
  );
  const set = exercise?.sets.find((s) => s.id === cursor?.setId);
  const typing: Typing = {
    cell: cursor,
    onCell: ({ id }, field) => {
      const all = running?.session.exercises.flatMap((e) => e.sets) ?? [];
      const was = Object.fromEntries(
        all.map(({ id, kg, kgTyped = false }) => [id, { kg, kgTyped }]),
      );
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
     * to those that held its weight, so another or a lighter one stays, and only until a set with a
     * weight of its own. After a pain it goes to none, or they would be too heavy again.
     */
    const write = (value: string) =>
      void workout.change((r) => {
        const sets = r.session.exercises.flatMap((e) =>
          e.entryId === exercise.entryId ? e.sets : [],
        );
        const at = sets.findIndex((s) => s.id === setId);
        const now = sets[at];
        if (!now) return r;
        const later = sets.slice(at + 1).filter((s) => s.warmup === now.warmup);
        const held = (s: LiveSet) => was[s.id]?.kg ?? s.kg;
        const own = later.findIndex((s) => s.kgTyped);
        const following = r.hurt.some(({ key }) => key === exercise.key)
          ? []
          : later.slice(0, own < 0 ? undefined : own).filter((s) => held(s) === held(now));
        const from = now.completedAt === null ? later : following;
        const also = kg ? from.filter((s) => s.completedAt === null) : [];
        const number = value === "" ? null : Number(value);
        // A weight of 0 isn't known
        const to = kg ? { kg: number ?? 0, kgTyped: !!number } : { [amount]: number };
        const session = [now, ...also].reduce((s, one) => {
          // An erased weight isn't passed on, so the later sets get theirs back
          const back = kg && !number && one !== now;
          const passed = kg && one !== now ? { ...to, kgTyped: false } : to;
          const next = back ? (was[one.id] ?? { kg: one.kg }) : passed;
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
    const weight = help ? "kg of help" : isSaidEach(exercise.key) ? "Each dumbbell" : "Weight";
    const what = kg ? weight : exercise.timed ? "Seconds" : "Reps";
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

  return { typing, pad, hide, list, content };
}
