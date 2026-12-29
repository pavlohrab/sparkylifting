/** The machines of cardio, as rows. */
import type { Machine } from "../cardio/core";
import { Still } from "./BuilderRow";
import { MACHINE_LIST, MACHINES } from "./cardioNames";
import { ReadyRow } from "./ReadyRow";

export function CardioList(p: {
  onChoose: (machine: Machine) => void;
  /** Where one is chosen before Start, it has the check. Without it a row leads on. */
  chosen?: Machine | null;
}) {
  return MACHINE_LIST.map((machine) => (
    <ReadyRow
      key={machine}
      name={MACHINES[machine].name}
      picture={<Still catalogId={MACHINES[machine].catalogId} name={MACHINES[machine].name} />}
      {...(p.chosen !== undefined && {
        end: p.chosen === machine ? ("check" as const) : null,
        state: { selected: p.chosen === machine },
      })}
      onPress={() => p.onChoose(machine)}
    />
  ));
}
