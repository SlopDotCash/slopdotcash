// spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"; spec/frontend/composition.md, "Account changes erase drafts and preserve every child invariant"
import { Cause, Effect, Exit, type Fiber, type ManagedRuntime } from "effect";
import { useRef, useState, useSyncExternalStore } from "react";
import { watchAccountEviction } from "./runtime.vibe";

export type Settled<A> =
  | { readonly status: "running" }
  | { readonly status: "done"; readonly value: A }
  | { readonly status: "failed"; readonly message: string };

export type Done<A> =
  | { readonly ok: true; readonly value: A }
  | { readonly ok: false; readonly message: string };

const defaultFallback = "The request failed. Try again.";
const MAX_CACHE_ENTRIES = 64;

export function messageOf(cause: Cause.Cause<unknown>, fallback = defaultFallback): string {
  const error: unknown = Cause.squash(cause);
  return typeof error === "object" && error !== null && "message" in error && typeof error.message === "string" && error.message !== ""
    ? error.message
    : fallback;
}

export async function run<A, E, R>(
  runtime: ManagedRuntime.ManagedRuntime<R, unknown>,
  work: Effect.Effect<A, E, R>,
  fallback = defaultFallback,
): Promise<Done<A>> {
  const exit = await runtime.runPromiseExit(work);
  return Exit.isSuccess(exit) ? { ok: true, value: exit.value } : { ok: false, message: messageOf(exit.cause, fallback) };
}

interface Entry {
  shown: Settled<unknown>;
  started: boolean;
  pending: boolean;
  fiber: Fiber.Fiber<unknown, unknown> | undefined;
  readonly listeners: Set<() => void>;
  readonly subscribe: (notify: () => void) => () => void;
  readonly restart: () => void;
}

const entries = new WeakMap<object, Map<string, Entry>>();
const privateKeys = new WeakMap<object, Set<string>>();
const watchedTargets = new WeakMap<object, WeakSet<object>>();
const pendingSweeps = new WeakMap<object, Set<Entry>>();

function evictEntry(existing: Entry): void {
  const active = existing.fiber;
  existing.fiber = undefined;
  existing.started = false;
  existing.shown = { status: "running" };
  active?.interruptUnsafe();
  for (const listener of existing.listeners) listener();
}

function trimCache(runtime: object, keyed: Map<string, Entry>): void {
  while (keyed.size > MAX_CACHE_ENTRIES) {
    let evictedAny = false;
    for (const [oldest, evicted] of keyed) {
      if (evicted.listeners.size > 0 || evicted.pending) continue;
      keyed.delete(oldest);
      privateKeys.get(runtime)?.delete(oldest);
      evictEntry(evicted);
      evictedAny = true;
      break;
    }
    if (!evictedAny) return;
  }
}

function schedulePendingSweep<R>(runtime: ManagedRuntime.ManagedRuntime<R, unknown>, keyed: Map<string, Entry>): void {
  if (keyed.size <= MAX_CACHE_ENTRIES || pendingSweeps.has(runtime)) return;
  const batch = new Set<Entry>();
  for (const entry of keyed.values()) if (entry.pending) batch.add(entry);
  pendingSweeps.set(runtime, batch);
  runtime.runFork(
    Effect.sleep(0).pipe(
      Effect.andThen(
        Effect.sync(() => {
          pendingSweeps.delete(runtime);
          for (const entry of batch) entry.pending = false;
          trimCache(runtime, keyed);
          for (const entry of keyed.values()) {
            if (entry.pending) {
              schedulePendingSweep(runtime, keyed);
              break;
            }
          }
        }),
      ),
    ),
  );
}

function newEntry<A, E, R>(
  runtime: ManagedRuntime.ManagedRuntime<R, unknown>,
  work: () => Effect.Effect<A, E, R>,
  interruptOnUnsubscribe: boolean,
  onSubscribe?: () => void,
  onRelease?: () => void,
): Entry {
  const notifyAll = () => {
    for (const listener of entry.listeners) listener();
  };

  const start = () => {
    entry.started = true;
    const fiber = runtime.runFork(work());
    entry.fiber = fiber;
    fiber.addObserver((exit) => {
      if (entry.fiber !== fiber) return;
      entry.fiber = undefined;
      if (Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)) return;
      entry.shown = Exit.isSuccess(exit)
        ? { status: "done", value: exit.value }
        : { status: "failed", message: messageOf(exit.cause) };
      notifyAll();
    });
  };

  const entry: Entry = {
    shown: { status: "running" },
    started: false,
    pending: true,
    fiber: undefined,
    listeners: new Set(),
    subscribe: (notify) => {
      entry.pending = false;
      onSubscribe?.();
      entry.listeners.add(notify);
      if (!entry.started) start();
      return () => {
        entry.listeners.delete(notify);
        if (interruptOnUnsubscribe && entry.listeners.size === 0 && entry.fiber !== undefined) {
          const active = entry.fiber;
          entry.fiber = undefined;
          entry.started = false;
          active.interruptUnsafe();
        }
        if (entry.listeners.size === 0) onRelease?.();
      };
    },
    restart: () => {
      if (entry.fiber !== undefined) {
        const active = entry.fiber;
        entry.fiber = undefined;
        active.interruptUnsafe();
      }
      entry.shown = { status: "running" };
      entry.started = false;
      notifyAll();
      if (entry.listeners.size > 0) start();
    },
  };
  return entry;
}

function entryOf<A, E, R>(
  runtime: ManagedRuntime.ManagedRuntime<R, unknown>,
  key: string,
  work: () => Effect.Effect<A, E, R>,
  onSubscribe?: () => void,
): Entry {
  let keyed = entries.get(runtime);
  if (keyed === undefined) {
    keyed = new Map<string, Entry>();
    entries.set(runtime, keyed);
  }
  const known = keyed.get(key);
  if (known !== undefined) {
    keyed.delete(key);
    keyed.set(key, known);
    if (known.listeners.size === 0) {
      known.pending = true;
      schedulePendingSweep(runtime, keyed);
    }
    return known;
  }
  const entry = newEntry(runtime, work, false, onSubscribe, () => trimCache(runtime, keyed));
  keyed.set(key, entry);
  schedulePendingSweep(runtime, keyed);
  trimCache(runtime, keyed);
  return entry;
}

function useShown<A>(entry: Entry): Settled<A> {
  return useSyncExternalStore(entry.subscribe, () => entry.shown, () => entry.shown) as Settled<A>;
}

export function useOnce<A, E, R>(
  runtime: ManagedRuntime.ManagedRuntime<R, unknown>,
  key: string,
  work: () => Effect.Effect<A, E, R>,
): Settled<A> {
  return useShown(entryOf(runtime, key, work));
}

export function retryOnce(runtime: object, key: string): void {
  entries.get(runtime)?.get(key)?.restart();
}

function clearPrivateOnce(runtime: object): void {
  const keys = privateKeys.get(runtime);
  if (keys === undefined || keys.size === 0) return;
  const keyed = entries.get(runtime);
  const evicted: Entry[] = [];
  for (const key of keys) {
    const existing = keyed?.get(key);
    if (existing !== undefined) evicted.push(existing);
    keyed?.delete(key);
  }
  keys.clear();
  for (const existing of evicted) evictEntry(existing);
}

function watchEviction<W>(watcher: ManagedRuntime.ManagedRuntime<W, unknown>, target: object): void {
  let targets = watchedTargets.get(watcher);
  if (targets === undefined) {
    targets = new WeakSet<object>();
    watchedTargets.set(watcher, targets);
  }
  if (targets.has(target)) return;
  targets.add(target);
  watcher.runFork(watchAccountEviction(() => clearPrivateOnce(target)));
}

export function usePrivateOnce<A, E, R, W = R>(
  runtime: ManagedRuntime.ManagedRuntime<R, unknown>,
  key: string,
  work: () => Effect.Effect<A, E, R>,
  watcher?: ManagedRuntime.ManagedRuntime<W, unknown>,
): Settled<A> {
  const register = () => {
    let keys = privateKeys.get(runtime);
    if (keys === undefined) {
      keys = new Set<string>();
      privateKeys.set(runtime, keys);
    }
    keys.add(key);
    if (watcher !== undefined) watchEviction(watcher, runtime);
    else watchEviction(runtime, runtime);
  };
  return useShown(entryOf(runtime, key, work, register));
}

export function useMounted<A, E, R>(
  runtime: ManagedRuntime.ManagedRuntime<R, unknown>,
  work: () => Effect.Effect<A, E, R>,
): Settled<A> {
  const [entry] = useState(() => newEntry(runtime, work, true));
  return useShown(entry);
}

export function useAction<R>(runtime: ManagedRuntime.ManagedRuntime<R, unknown>, fallback = defaultFallback) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const runningRef = useRef(false);

  const act = <A, E>(work: Effect.Effect<A, E, R>, then?: (value: A) => void): void => {
    if (runningRef.current) return;
    runningRef.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    void run(runtime, work, fallback).then((done) => {
      runningRef.current = false;
      setBusy(false);
      if (done.ok) then?.(done.value);
      else setError(done.message);
    });
  };

  return { busy, error, notice, setNotice, act };
}

export function useNow(): number {
  const [now] = useState(() => Date.now());
  return now;
}
