// spec/frontend/navigation.md, "The browser remembers its requested page independently of authentication"
import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  addEventListener("popstate", notify);
  addEventListener("hashchange", notify);
  return () => {
    listeners.delete(notify);
    removeEventListener("popstate", notify);
    removeEventListener("hashchange", notify);
  };
};

const address = () => `${location.search}${location.hash}`;

/** @throws {never} */
export function useQuery(): { readonly params: URLSearchParams; readonly hash: string } {
  const shown = useSyncExternalStore(subscribe, address, address);
  const at = shown.indexOf("#");
  return { params: new URLSearchParams(at < 0 ? shown : shown.slice(0, at)), hash: at < 0 ? "" : shown.slice(at) };
}

/** @throws {never} */
export function writeQuery(values: Readonly<Record<string, string>>, notify = true): void {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(values)) {
    const recordedKey = key.trim();
    if (recordedKey === "") continue;
    const recordedValue = value.trim();
    for (const existing of [...url.searchParams.keys()]) if (existing.trim() === recordedKey) url.searchParams.delete(existing);
    if (recordedValue) url.searchParams.set(recordedKey, recordedValue);
  }
  if (url.href === location.href) return;
  history.replaceState(history.state, "", url);
  if (notify) for (const listener of listeners) listener();
}
