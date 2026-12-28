import { momentOf } from "../../core/body";
import type { Machine } from "../core";

export const MACHINES: [Machine, string][] = [
  ["tread", "Treadmill"],
  ["bike", "Bike"],
  ["ellip", "Elliptical"],
  ["row", "Rower"],
  ["run", "Run"],
  ["climb", "Stair climber"],
];
export const machineName = (machine: Machine) => MACHINES.find(([m]) => m === machine)![1];

export const clockText = (sec: number) => {
  const s = Math.ceil(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
export const today = () => momentOf(new Date()).day;
