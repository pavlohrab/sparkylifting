import { momentOf } from "../../core/body";
import { clock } from "../../screens/words";
import { MACHINES } from "../../screens/cardioNames";
import type { Machine } from "../core";

export const machineName = (machine: Machine) => MACHINES[machine].name;

export const clockText = (sec: number) => clock(Math.ceil(sec));
export const today = () => momentOf(new Date()).day;
