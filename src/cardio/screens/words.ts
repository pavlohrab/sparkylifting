import { momentOf } from "../../core/body";
import { clock } from "../../screens/words";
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

export const clockText = (sec: number) => clock(Math.ceil(sec));
export const today = () => momentOf(new Date()).day;
