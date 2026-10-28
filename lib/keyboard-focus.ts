export type FieldFocusInfo = {
  pageY: number;
  height: number;
};

type Listener = (info: FieldFocusInfo) => void;

const listeners = new Set<Listener>();

/**
 * FormField zgłasza pozycję na ekranie po focusie, a KeyboardAwareForm
 * przewija tak, żeby pole zostało nad klawiaturą.
 */
export function notifyFieldFocused(info: FieldFocusInfo): void {
  for (const listener of listeners) {
    listener(info);
  }
}

export function subscribeFieldFocus(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
