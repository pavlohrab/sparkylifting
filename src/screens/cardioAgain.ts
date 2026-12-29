/** A past cardio workout as the big card of Train offers it again. */
import { SESSIONS, type SessionMachine } from "../cardio/core";
import type { Record_, StartWhat } from "../cardio/services/types";
import type { LiftingServices } from "../services/types";
import { MACHINES } from "./cardioNames";

export type CardioAgain = {
  /** The name of what starts, which is another workout when today moves it to another machine. */
  title: string;
  machine: SessionMachine;
  /** What today says about it, or nothing. */
  line: string;
  /** `null` when today closes it. */
  what: StartWhat | null;
};

/** The timer has no screen to start it from, and a newer version can have other machines. */
export const comesAgain = (record: Record_): boolean =>
  record.kind !== "timer" && Object.hasOwn(MACHINES, record.machine);

export async function cardioAgain(
  { cardio }: Pick<LiftingServices, "cardio">,
  record: Record_,
  today: string,
): Promise<CardioAgain | null> {
  if (record.kind === "timer" || !comesAgain(record)) return null;
  const { machine, name, id } = record;
  // An empty workout and one of a watch have no session. Their machine starts empty
  if (record.free || record.watch || !Object.hasOwn(SESSIONS, id)) {
    return { title: name, machine, line: "", what: { empty: machine } };
  }
  const offer = await cardio.today(today, machine, id);
  if (offer.state === "closed") return { title: name, machine, line: offer.line, what: null };
  if (offer.state !== "offer") return null;
  const { session, line } = offer;
  const title = session.machine === machine ? name : session.name;
  return { title, machine: session.machine, line, what: { id, name } };
}
