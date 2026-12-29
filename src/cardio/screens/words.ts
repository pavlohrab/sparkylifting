import { momentOf } from "../../core/body";
import { clock } from "../../screens/words";
import { MACHINES } from "../../screens/cardioNames";
import type { LogStep, Machine } from "../core";

export const machineName = (machine: Machine) => MACHINES[machine].name;

export const clockText = (sec: number) => clock(Math.ceil(sec));
export const today = () => momentOf(new Date()).day;

/** A part of an empty workout with the numbers that were set, such as "Treadmill, 5.5 km/h". */
export function numbersText({ machine, speed, inc, level }: LogStep): string {
  const word = machine === "row" || machine === "bike" ? "resistance" : "level";
  return [
    machineName(machine!),
    speed !== undefined && `${speed} km/h`,
    !!inc && `${inc}% incline`,
    level !== undefined && `${word} ${level}`,
  ]
    .filter(Boolean)
    .join(", ");
}
