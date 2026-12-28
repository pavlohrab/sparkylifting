/**
 * The weekly review as Train shows it. What was tapped stays with its Undo until Done, also when the
 * sheet is closed, and as long as the app runs.
 */
import { useIsFocused } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState } from "react";
import { byId } from "../catalog/types";
import { keyOf } from "../core/dayPlan";
import type { Routine } from "../core/routineTypes";
import { addLog } from "../log";
import { mondayOf } from "../services/reviewFind";
import type { Lighter, ReviewItem, ReviewServices, WeekReview } from "../services/reviewTypes";
import { useServices } from "../services/types";
import { useToast } from "../ui/Toast";
import { counted } from "./words";

/** `text` says what the tap did. */
export type Made = { text: string; undo(): Promise<void> };
export type Shown = {
  /** The day it was read. With a change made, the day before that change. */
  day: string;
  review: WeekReview;
  /** By the key of the item, or `lighter`. */
  made: Record<string, Made>;
  /** The keys of changes that no longer fit. */
  gone: string[];
};
type State = { shown: Shown | null; waiting: Lighter | null; routines: Routine[] };

const LIGHTER = "lighter";
/** Train draws all else first, because working the review out takes a while. */
const LATER = 300;
const kept = new WeakMap<ReviewServices, Shown>();

export const setsOf = (routines: Routine[], routineId: string, key: string): number => {
  const routine = routines.find(({ id }) => id === routineId);
  if (routine?.sport !== "lift") return 0;
  return routine.exercises.find((each) => keyOf(each) === key)?.sets ?? 0;
};

export const restSaid = (seconds: number) =>
  seconds % 60 ? `${seconds} seconds` : counted(seconds / 60, "minute");

export const nameOf = (id: string) => byId(id)?.name ?? "";

function didText(item: ReviewItem, routines: Routine[]): string {
  const { offer, key, routineId, routineName } = item;
  switch (offer.kind) {
    case "rest":
      return `You rest ${restSaid(offer.seconds)} in ${routineName} now.`;
    case "sets":
      return `You do ${offer.sets} sets in ${routineName} now.`;
    case "swap":
      return `You do ${nameOf(offer.to)} in ${routineName} now.`;
    case "harder": {
      const setsSaid = (id: string) => counted(setsOf(routines, routineId, id), "set");
      const rest = setsOf(routines, routineId, key) ? ` and ${setsSaid(key)} of ${item.name}` : "";
      return `You do ${setsSaid(offer.to)} of ${nameOf(offer.to)}${rest} in ${routineName} now.`;
    }
  }
}

/** What was tapped or no longer fits stays as it was shown. The others are as they are now. */
function merged(old: Shown | null, fresh: WeekReview | null, today: string): Shown | null {
  if (!old || Object.keys(old.made).length === 0) {
    if (!fresh) return null;
    // Nothing was tapped, so the list is of this week, also when an older one was shown before
    const gone = old && mondayOf(old.day) === mondayOf(today) ? old.gone : [];
    return { day: today, review: fresh, made: {}, gone };
  }
  if (old.review.kind !== "changes") return old;
  const now = fresh?.kind === "changes" ? fresh.items : [];
  const items = old.review.items.flatMap((item) => {
    if (old.made[item.key]) return [item];
    return now.filter(({ key }) => key === item.key);
  });
  return { ...old, review: { kind: "changes", items } };
}

/** `paused` is for a running workout, which has no row. */
export function useWeekReview(today: string, paused: boolean) {
  const { review, routines, plan } = useServices();
  const { show } = useToast();
  const focused = useIsFocused();
  const [state, setState] = useState<State>(() => ({
    shown: kept.get(review) ?? null,
    waiting: null,
    routines: [],
  }));
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const last = useRef(0);

  const keep = useCallback(
    (shown: Shown | null) => {
      if (shown) kept.set(review, shown);
      else kept.delete(review);
      setState((old) => ({ ...old, shown }));
    },
    [review],
  );

  const load = useCallback(async () => {
    const now = ++last.current;
    try {
      const waiting = await review.lighter();
      let shown = kept.get(review) ?? null;
      // The lighter workout was done
      if (!waiting && shown?.made[LIGHTER]) shown = null;
      // With a lighter workout that waits there is nothing new to work out
      const fresh = waiting && !shown ? null : await review.read(today);
      const list = await routines.list();
      if (now !== last.current) return;
      const next = merged(shown, fresh, today);
      if (next) kept.set(review, next);
      else kept.delete(review);
      setState({ shown: next, waiting, routines: list });
    } catch (error) {
      addLog(`[Lifting] Could not read the weekly review: ${error}`, "ERROR");
    }
  }, [review, routines, today]);

  useEffect(() => {
    if (!focused || paused) return;
    let timer: ReturnType<typeof setTimeout>;
    const soon = () => {
      clearTimeout(timer);
      // A tap reads by itself when it is through
      timer = setTimeout(() => void (working.current || load()), LATER);
    };
    soon();
    const stops = [routines.onChange(soon), plan.onChange(soon)];
    return () => {
      clearTimeout(timer);
      stops.forEach((stop) => stop());
    };
  }, [focused, paused, load, routines, plan]);

  /** One tap at a time, and all is read again before the next one. */
  const inTurn = async (work: () => Promise<void>, failed: string) => {
    if (working.current) return;
    working.current = true;
    // A read from before the tap could drop what gets its Undo now
    last.current++;
    setBusy(true);
    try {
      await work();
    } catch (error) {
      addLog(`[Lifting] The weekly review: ${error}`, "ERROR");
      show(failed);
    }
    await load();
    working.current = false;
    setBusy(false);
  };

  const change = (next: (shown: Shown) => Partial<Shown>) => {
    const shown = kept.get(review);
    if (shown) keep({ ...shown, ...next(shown) });
  };
  const made = (key: string, one: Made) =>
    change((shown) => ({ made: { ...shown.made, [key]: one } }));
  const unmade = (key: string) =>
    change((shown) => ({
      made: Object.fromEntries(Object.entries(shown.made).filter(([each]) => each !== key)),
    }));
  const NOT_SAVED = "That couldn’t be saved. Try again.";

  return {
    ...state,
    busy,
    take: (item: ReviewItem) =>
      inTurn(async () => {
        try {
          const { undo } = await review.take(item);
          made(item.key, { text: didText(item, await routines.list()), undo });
        } catch (error) {
          if (!String(error).includes("no longer fits")) throw error;
          change((shown) => ({ gone: [...shown.gone, item.key] }));
          show("This change no longer fits.");
        }
      }, NOT_SAVED),
    makeLighter: (lighter: Lighter) =>
      inTurn(async () => {
        const { undo } = await review.makeLighter(lighter);
        const text = `${lighter.name} has ${counted(lighter.sets, "set")} next time.`;
        made(LIGHTER, { text, undo });
      }, NOT_SAVED),
    undo: (key: string) =>
      inTurn(async () => {
        const one = kept.get(review)?.made[key];
        // Without one, it is a lighter workout from before this start of the app
        if (one) await one.undo();
        else await review.dropLighter();
        unmade(key);
      }, "That couldn’t be undone. Try again."),
    done: (then: () => void) =>
      inTurn(async () => {
        const shown = kept.get(review);
        if (shown) {
          const { kind } = shown.review;
          const keys = kind === "changes" ? shown.review.items.map(({ key }) => key) : [LIGHTER];
          // A list of last week closes last week, so the new one still comes
          const day = mondayOf(today) === mondayOf(shown.day) ? today : shown.day;
          await review.close(keys, day);
          keep(null);
        }
        then();
      }, NOT_SAVED),
  };
}
