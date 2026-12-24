// spec/frontend/composition.md, "Sign-in keeps only a safe same-origin return destination"
import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();

const notifyAll = () => {
  for (const listener of listeners) listener();
};

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  if (typeof addEventListener === "undefined") {
    return () => {
      listeners.delete(notify);
    };
  }
  addEventListener("popstate", notify);
  addEventListener("hashchange", notify);
  return () => {
    listeners.delete(notify);
    removeEventListener("popstate", notify);
    removeEventListener("hashchange", notify);
  };
};

const address = () => (typeof location === "undefined" ? "/" : `${location.pathname}${location.search}${location.hash}`);

const serverAddress = () => "/";

export function navigateWithin(href: string): void {
  const address = typeof href === "string" ? href.trim() : "";
  if (address === "" || typeof history === "undefined") return;
  try {
    history.pushState({}, "", address);
  } catch {
    return;
  }
  try {
    if (typeof dispatchEvent !== "undefined") dispatchEvent(new Event("slop:address"));
  } catch {
    // Listeners below still hear about the navigation that did happen.
  }
  notifyAll();
}

export function useAddress(): string {
  return useSyncExternalStore(subscribe, address, serverAddress);
}
