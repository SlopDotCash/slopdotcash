// spec/frontend/composition.md, "Sign-in keeps only a safe same-origin return destination"; spec/frontend/routes.md, "A fragment destination opens its section and stays aligned until it settles or the reader takes over"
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
  if (typeof history === "undefined") return;
  const next = typeof location === "undefined" ? null : URL.parse(href, location.href);
  const pageChange = next !== null && next.pathname !== location.pathname && next.hash === "";
  history.pushState({}, "", href);
  if (typeof dispatchEvent !== "undefined") dispatchEvent(new Event("slop:address"));
  notifyAll();
  if (pageChange && typeof scrollTo !== "undefined") scrollTo({ top: 0, left: 0, behavior: "instant" });
}

export function useAddress(): string {
  return useSyncExternalStore(subscribe, address, serverAddress);
}
