/** Takes the number of the field that is open, if there is one. Only one has the cursor. */
let takeOpen: (() => void) | null = null;

/** A stepper says how its open field is left. The result ends that. */
export function whileTyping(take: () => void): () => void {
  takeOpen = take;
  return () => {
    if (takeOpen === take) takeOpen = null;
  };
}

/**
 * A tap on a button leaves the field open, so `Press` calls this first. What the button does then
 * has to read the values anew, because `onType` may just have changed them.
 */
export function takeTyped() {
  takeOpen?.();
}
