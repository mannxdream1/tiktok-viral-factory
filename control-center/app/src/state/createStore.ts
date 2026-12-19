import { useRef, useSyncExternalStore } from 'react';

export interface Store<T> {
  get(): T;
  set(patch: Partial<T> | ((s: T) => Partial<T>)): void;
  subscribe(fn: () => void): () => void;
}

export function createStore<T extends object>(initial: T): Store<T> {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(patch) {
      const p = typeof patch === 'function' ? patch(state) : patch;
      state = { ...state, ...p };
      listeners.forEach((l) => l());
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

/** Subscribe to a slice; re-renders only when the selected value changes (Object.is). */
export function useStore<T extends object, S>(store: Store<T>, selector: (s: T) => S): S {
  const last = useRef<{ state: T; value: S } | null>(null);
  const getSnapshot = () => {
    const s = store.get();
    if (last.current && last.current.state === s) return last.current.value;
    const v = selector(s);
    if (last.current && Object.is(last.current.value, v)) {
      last.current = { state: s, value: last.current.value };
      return last.current.value;
    }
    last.current = { state: s, value: v };
    return v;
  };
  return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);
}
