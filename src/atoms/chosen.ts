/** What the person chose on the start screen, for the next time. */

/** The one chosen last time, or `null` if it is the first one or it is not one of them any more. */
export function chosen<Choice extends string>(what: string, choices: readonly Choice[]): Choice | null {
  try {
    const saved = localStorage.getItem(keyOf(what));
    return choices.find((each) => each === saved) ?? null;
  } catch {
    // Without storage, in a private window for instance, it is asked every time.
    return null;
  }
}

export function remember(what: string, choice: string): void {
  try {
    localStorage.setItem(keyOf(what), choice);
  } catch (err) {
    console.warn(`The ${what} will not be remembered:`, err);
  }
}

function keyOf(what: string): string {
  return `atoms:${what}`;
}
