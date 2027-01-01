// spec/frontend/recordPages.md, "Story: Read the public record and published payout receipts without mistaking failure for an empty record"; spec/frontend/recordPages.md, "A failed record read shows unavailable with retry and never empty receipts, and remount drops pending answers"
import { Cause, Exit, type Fiber } from "effect";
import { useState, useSyncExternalStore } from "react";
import type { PageRuntime } from "../../app/runtime.vibe";
import { loadPublicRecord, type PublicRecord, recordPage, type RecordPageController, type RecordPageSnapshot } from "../../reads/record.vibe";

export type PublicRecordState =
  | { readonly status: "loading" }
  | { readonly status: "failed" }
  | { readonly status: "ready"; readonly value: PublicRecord };

interface RecordStore {
  readonly get: () => PublicRecordState;
  readonly subscribe: (notify: () => void) => () => void;
  readonly retry: () => void;
}

const LOADING: PublicRecordState = { status: "loading" };

function viewOf(snapshot: RecordPageSnapshot): PublicRecordState {
  if (snapshot.shown === "ShownLoading") return LOADING;
  if (snapshot.shown === "ShownUnavailable" || snapshot.record === undefined) return { status: "failed" };
  return { status: "ready", value: snapshot.record };
}

function makeRecordStore(runtime: PageRuntime): RecordStore {
  let shown: PublicRecordState = LOADING;
  let controller: RecordPageController | undefined;
  let activeFiber: Fiber.Fiber<unknown, unknown> | undefined;
  let generation = 0;
  let mounted = false;
  const listeners = new Set<() => void>();

  const notifyAll = () => {
    for (const listener of listeners) listener();
  };

  const publish = (next: PublicRecordState) => {
    if (shown === next) return;
    shown = next;
    notifyAll();
  };

  const fetchFor = (owner: RecordPageController, life: number, mine: number) => {
    const fiber = runtime.runFork(loadPublicRecord());
    activeFiber = fiber;
    fiber.addObserver((exit) => {
      if (activeFiber === fiber) activeFiber = undefined;
      if (Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)) return;
      const value = Exit.isSuccess(exit) ? exit.value : undefined;
      void runtime
        .runPromise(owner.settle(life, value))
        .then(() => {
          if (mine !== generation) return;
          return runtime.runPromise(owner.snapshot()).then((snap) => {
            if (mine !== generation) return;
            publish(viewOf(snap));
          });
        })
        .catch(() => { if (mine === generation) publish({ status: "failed" }); });
    });
  };

  const startFresh = () => {
    generation += 1;
    const mine = generation;
    if (activeFiber !== undefined) {
      const previous = activeFiber;
      activeFiber = undefined;
      previous.interruptUnsafe();
    }
    publish(LOADING);
    const existing = controller;
    if (existing !== undefined) {
      void runtime
        .runPromise(existing.remount())
        .then((remounted) => {
          if (mine !== generation) return;
          if (remounted) {
            return runtime.runPromise(existing.snapshot()).then((snap) => {
              if (mine !== generation) return;
              publish(viewOf(snap));
              fetchFor(existing, snap.state.life, mine);
            });
          }
          return runtime.runPromise(recordPage()).then((fresh) => {
            if (mine !== generation) return;
            controller = fresh;
            fetchFor(fresh, 1, mine);
          });
        })
        .catch(() => { if (mine === generation) publish({ status: "failed" }); });
      return;
    }
    void runtime
      .runPromise(recordPage())
      .then((fresh) => {
        if (mine !== generation) return;
        controller = fresh;
        fetchFor(fresh, 1, mine);
      })
      .catch(() => { if (mine === generation) publish({ status: "failed" }); });
  };

  const retry = () => {
    if (!mounted) return;
    if (controller === undefined) {
      startFresh();
      return;
    }
    const current = controller;
    generation += 1;
    const mine = generation;
    if (activeFiber !== undefined) {
      const previous = activeFiber;
      activeFiber = undefined;
      previous.interruptUnsafe();
    }
    void runtime
      .runPromise(current.retry())
      .then((accepted) => {
        if (mine !== generation) return;
        if (!accepted) {
          startFresh();
          return;
        }
        return runtime.runPromise(current.snapshot()).then((snap) => {
          if (mine !== generation) return;
          publish(viewOf(snap));
          fetchFor(current, snap.state.life, mine);
        });
      })
      .catch(() => { if (mine === generation) publish({ status: "failed" }); });
  };

  return {
    get: () => shown,
    subscribe: (notify) => {
      listeners.add(notify);
      if (!mounted) {
        mounted = true;
        startFresh();
      }
      return () => {
        listeners.delete(notify);
        if (listeners.size === 0) {
          mounted = false;
          generation += 1;
          if (activeFiber !== undefined) {
            const active = activeFiber;
            activeFiber = undefined;
            active.interruptUnsafe();
          }
          shown = LOADING;
        }
      };
    },
    retry,
  };
}

export function usePublicRecord(runtime: PageRuntime): { readonly state: PublicRecordState; readonly retry: () => void } {
  const [binding, setBinding] = useState(() => ({ runtime, store: makeRecordStore(runtime) }));
  let store = binding.store;
  if (binding.runtime !== runtime) {
    const next = { runtime, store: makeRecordStore(runtime) };
    setBinding(next);
    store = next.store;
  }
  const state = useSyncExternalStore(store.subscribe, store.get, store.get);
  return { state, retry: store.retry };
}
