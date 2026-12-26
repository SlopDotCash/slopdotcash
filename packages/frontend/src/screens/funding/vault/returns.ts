// spec/frontend/projections.md, "A public deposit asks the wallet only while the project stands as it was reviewed"
import { useState, useSyncExternalStore } from "react";
import { pageHidden } from "./pageVisibility.ts";

let returns = 0;
const listeners = new Set<() => void>();

function returned() {
  if (pageHidden()) return;
  returns += 1;
  for (const listener of listeners) listener();
}

function subscribe(notify: () => void): () => void {
  if (listeners.size === 0) {
    document.addEventListener("visibilitychange", returned);
    window.addEventListener("focus", returned);
  }
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
    if (listeners.size > 0) return;
    document.removeEventListener("visibilitychange", returned);
    window.removeEventListener("focus", returned);
  };
}

const counted = () => returns;

/** @throws {never} */
export function useReturns(): number | undefined {
  const now = useSyncExternalStore(subscribe, counted, counted);
  const [first] = useState(now);
  return now === first ? undefined : now;
}
