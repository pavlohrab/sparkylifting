/**
 * What the person does as planned today, from Changed for today. It holds only while the reason,
 * the marks and the injuries are those that they saw, so a new pain is never skipped. It isn't
 * stored: after a stop of the app the day is as careful as before.
 */
import { useState } from "react";
import { type Body, momentOf } from "../core/body";
import type { Routine } from "../core/routineTypes";
import type { Change } from "../core/targetTypes";
import { addLog } from "../log";
import { useServices } from "../services/types";

/** By the id of the routine and the key of the exercise, what the change said. */
export type Kept = Record<string, Record<string, string>>;

/** The marks and the injuries. A pain on an injured place changes no reason, but it changes this. */
export const stampOf = ({ marks, injuries }: Body): string =>
  JSON.stringify([
    marks.map(({ muscle, kind }) => `${muscle} ${kind}`).sort(),
    injuries.map(({ area, side, cleared }) => `${area} ${side} ${cleared}`).sort(),
  ]);

const said = ({ kind, why }: Change, stamp: string) => `${kind}:${why}:${stamp}`;

/** The keys of the changes that still say what they said. */
export const keptKeys = (
  kept: Record<string, string> = {},
  changes: Change[],
  stamp: string,
): string[] =>
  changes.filter((change) => kept[change.key] === said(change, stamp)).map(({ key }) => key);

export function useKept() {
  const { workout, body } = useServices();
  const today = momentOf(new Date()).day;
  const [held, setHeld] = useState<{ day: string; kept: Kept }>({ day: today, kept: {} });
  const kept = held.day === today ? held.kept : NONE;

  const keep = (routineId: string, change: Change, stamp: string, on: boolean) =>
    setHeld(({ day, kept: old }) => {
      const before = day === today ? old : NONE;
      const { [change.key]: _, ...others } = before[routineId] ?? {};
      const next = on ? { ...others, [change.key]: said(change, stamp) } : others;
      return { day: today, kept: { ...before, [routineId]: next } };
    });
  /** What to start this routine with. */
  const keysFor = async (routine: Routine): Promise<string[]> => {
    if (!Object.keys(kept[routine.id] ?? {}).length) return [];
    try {
      const [{ changes }, now] = await Promise.all([
        workout.prepare(routine, today, []),
        body.read(today),
      ]);
      return keptKeys(kept[routine.id], changes, stampOf(now));
    } catch (error) {
      addLog(`[Lifting] Could not read what is done as planned: ${error}`, "ERROR");
      return [];
    }
  };
  return { kept, keep, keysFor };
}

const NONE: Kept = {};
