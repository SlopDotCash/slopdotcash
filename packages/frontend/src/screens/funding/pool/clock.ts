// spec/frontend/fundPool.md, "A deposit review opens only for the month and the balance the amount was made for"
import { useSyncExternalStore } from "react";
import { pageHidden } from "../vault/pageVisibility.ts";

let now = 0;
const listeners = new Set<() => void>();

/** @throws {never} */
export function readClock(): number {
  now = Date.now();
  for (const listener of listeners) listener();
  return now;
}

function returned() {
  if (!pageHidden()) readClock();
}

function subscribe(notify: () => void): () => void {
  if (listeners.size === 0) {
    now = Date.now();
    document.addEventListener("visibilitychange", returned);
    window.addEventListener("focus", returned);
  }
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
    if (listeners.size > 0) return;
    now = 0;
    document.removeEventListener("visibilitychange", returned);
    window.removeEventListener("focus", returned);
  };
}

function shown(): number {
  if (now === 0) now = Date.now();
  return now;
}

/** @throws {never} */
export function usePageClock(): number {
  return useSyncExternalStore(subscribe, shown, shown);
}
