/** The machines of cardio, as rows. */
import type { Machine } from "../cardio/core";
import { Still } from "./BuilderRow";
import { MACHINE_LIST, MACHINES } from "./cardioNames";
import { ReadyRow } from "./ReadyRow";

export function CardioList(p: { onChoose: (machine: Machine) => void }) {
  return MACHINE_LIST.map((machine) => (
    <ReadyRow
      key={machine}
      name={MACHINES[machine].name}
      picture={<Still catalogId={MACHINES[machine].catalogId} name={MACHINES[machine].name} />}
      onPress={() => p.onChoose(machine)}
    />
  ));
}
