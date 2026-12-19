type Listener = () => void;

const listeners = new Set<Listener>();

/**
 * FormField prosi o pokazanie aktywnego pola (po focusie i gdy pole
 * rośnie przy pisaniu), a KeyboardAwareForm przewija tak, żeby pole
 * zostało nad klawiaturą. Pozycję pola formularz mierzy sam, w chwili
 * przewijania — zapamiętana wcześniej pozycja była nieaktualna po
 * pierwszym przewinięciu i widok „uciekał” przy kolejnych zdarzeniach.
 */
export function requestFocusedFieldVisible(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeFieldFocus(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
