import type { Machine, SessionMachine } from "../cardio/core";

/** The name of each machine, and the exercise of the catalog that shows it. */
export const MACHINES: Record<SessionMachine, { name: string; catalogId: string }> = {
  tread: { name: "Treadmill", catalogId: "treadmill-walking" },
  run: { name: "Run", catalogId: "running" },
  ellip: { name: "Elliptical", catalogId: "elliptical" },
  row: { name: "Rower", catalogId: "rowing-machine" },
  bike: { name: "Bike", catalogId: "stationary-bike" },
  climb: { name: "Stair climber", catalogId: "stair-climber" },
  timer: { name: "Timer", catalogId: "jump-rope" },
};

/** The machines in the order of the lists. The timer has no screen yet, so it has no row. */
export const MACHINE_LIST = (Object.keys(MACHINES) as SessionMachine[]).filter(
  (one): one is Machine => one !== "timer",
);
