// spec/frontend/projectDrafts.md, "A project setup draft belongs to one live document slot that a duplicated tab cannot take"; spec/frontend/projectDrafts.md, "Each saved setup draft has a strictly greater revision than the record it replaces"; spec/frontend/projectDrafts.md, "The legacy setup draft is imported once and the store falls back to memory when storage or locks are unavailable"
import { webCrypto } from "@repo/platform/crypto";
import { Effect, Layer, ManagedRuntime } from "effect";
import type { Driver, Options } from "../../gen/frontend__projectDrafts.conformance.ts";
import type { Event, SetupSlot, SetupStore } from "../../gen/frontend__projectDrafts.ts";
import { type DraftHandle, ProjectDrafts, projectDrafts, proposalDraftKey } from "../../src/flows/projects/draftStore.vibe";
import { Locks } from "../../src/platform/locks.vibe";
import { LocalStore, SessionStore, storageKeys, storeOver } from "../../src/platform/storage.vibe";

interface TabEntry {
  readonly tab: number;
  readonly handle: DraftHandle;
  readonly slotKey: string | undefined;
  readonly runtime: ManagedRuntime.ManagedRuntime<ProjectDrafts, unknown>;
}

const prefix = `${storageKeys.projectDraft.key}${encodeURIComponent(proposalDraftKey)}:`;
const pointerKey = `${prefix}tab`;
const importedKey = `${prefix}imported`;

function makeMemoryStorage(map: Map<string, string>, canWrite: () => boolean): Storage {
  return {
    get length() {
      return map.size;
    },
    key: (index) => [...map.keys()][index] ?? null,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      if (!canWrite()) throw new Error("storage not writable");
      map.set(key, value);
    },
    removeItem: (key) => {
      if (!canWrite()) throw new Error("storage not writable");
      map.delete(key);
    },
    clear: () => {
      if (!canWrite()) throw new Error("storage not writable");
      map.clear();
    },
  };
}

class ProjectDraftsHarness {
  private readonly localMap = new Map<string, string>();
  private readonly heldLocks = new Map<string, number>();
  private readonly slotOrder: Array<{ readonly slot: number; readonly key: string }> = [];
  private readonly slotByKey = new Map<string, number>();
  private readonly keyBySlot = new Map<number, string>();
  private readonly tabs = new Map<number, TabEntry>();
  private memoryTabs: number[] = [];
  private nextSlot = 1;
  private legacy = 0;
  private lastSaved = 0;
  private writable = true;

  private tabOpen(tab: number): boolean {
    return this.tabs.has(tab);
  }

  private heldSlotOf(tab: number): string | undefined {
    for (const [key, holder] of this.heldLocks) {
      if (holder === tab) return key;
    }
    return undefined;
  }

  private recordRevision(slotKey: string): void {
    const raw = this.localMap.get(slotKey);
    if (raw === undefined) return;
    const parsed = JSON.parse(raw) as { revision?: string };
    if (typeof parsed.revision === "string") {
      const rev = Number(parsed.revision);
      if (Number.isSafeInteger(rev)) this.lastSaved = rev;
    }
  }

  async dispatch(event: Event): Promise<"accepted" | "refused"> {
    switch (event.type) {
      case "observeLegacy": {
        if (event.legacyDraft <= 0) return "refused";
        this.legacy = event.legacyDraft;
        return "accepted";
      }
      case "openDraft": {
        if (event.tab <= 0 || this.tabOpen(event.tab)) return "refused";
        const sessionMap = new Map<string, string>();
        if (event.pointer.tag === "EmptyPointer") {
          sessionMap.set(pointerKey, "empty");
        } else if (event.pointer.tag === "SlotPointer") {
          sessionMap.set(pointerKey, this.keyBySlot.get(event.pointer.slot) ?? `__missing_slot_${event.pointer.slot}__`);
        }
        const localStorage = event.storageUsable ? makeMemoryStorage(this.localMap, () => this.writable) : undefined;
        const sessionStorage = event.storageUsable ? makeMemoryStorage(sessionMap, () => this.writable) : undefined;
        const tabLocks = Layer.succeed(Locks, {
          exclusive: (_name, work) => work,
          claim: (name) =>
            Effect.sync(() => {
              if (this.heldLocks.has(name)) return false;
              this.heldLocks.set(name, event.tab);
              return true;
            }),
        });
        const localLayer = Layer.effect(LocalStore, storeOver("local", localStorage));
        const sessionLayer = Layer.effect(SessionStore, storeOver("session", sessionStorage));
        const layer = Layer.provide(projectDrafts, Layer.mergeAll(localLayer, sessionLayer, tabLocks, webCrypto));
        const runtime = ManagedRuntime.make(layer);
        const handle = await runtime.runPromise(
          Effect.flatMap(ProjectDrafts, (store) => store.open(proposalDraftKey, this.legacy > 0 ? String(this.legacy) : null)),
        );
        if (!handle.stored) {
          this.memoryTabs.push(event.tab);
          this.tabs.set(event.tab, { tab: event.tab, handle, slotKey: undefined, runtime });
          return "accepted";
        }
        const chosenKey = sessionMap.get(pointerKey);
        if (chosenKey !== undefined && chosenKey !== "empty") {
          if (!this.slotByKey.has(chosenKey)) {
            const slotId = this.nextSlot;
            this.nextSlot += 1;
            this.slotByKey.set(chosenKey, slotId);
            this.keyBySlot.set(slotId, chosenKey);
            this.slotOrder.push({ slot: slotId, key: chosenKey });
            this.recordRevision(chosenKey);
          }
        }
        this.tabs.set(event.tab, { tab: event.tab, handle, slotKey: chosenKey, runtime });
        return "accepted";
      }
      case "saveDraft": {
        if (event.tab <= 0 || event.draftValue < 0) return "refused";
        const slotKey = this.heldSlotOf(event.tab);
        const entry = this.tabs.get(event.tab);
        if (slotKey === undefined || entry === undefined) return "refused";
        this.writable = event.storageWritable;
        try {
          await entry.runtime.runPromise(entry.handle.write(event.draftValue === 0 ? null : String(event.draftValue)));
        } finally {
          this.writable = true;
        }
        if (event.storageWritable && event.draftValue > 0) this.recordRevision(slotKey);
        return "accepted";
      }
      case "closeTab": {
        if (event.tab <= 0 || !this.tabOpen(event.tab)) return "refused";
        const entry = this.tabs.get(event.tab);
        this.tabs.delete(event.tab);
        this.memoryTabs = this.memoryTabs.filter((id) => id !== event.tab);
        for (const [key, holder] of [...this.heldLocks]) {
          if (holder === event.tab) this.heldLocks.delete(key);
        }
        if (entry !== undefined) await entry.runtime.dispose();
        return "accepted";
      }
    }
  }

  observe(): SetupStore {
    const slots: SetupSlot[] = this.slotOrder.map(({ slot, key }) => {
      const raw = this.localMap.get(key);
      const holder = this.heldLocks.get(key) ?? 0;
      if (raw === undefined) return { slot, revision: 0, value: 0, holder };
      const parsed = JSON.parse(raw) as { revision: string; value: string };
      return { slot, revision: Number(parsed.revision), value: Number(parsed.value), holder };
    });
    return {
      slots,
      nextSlot: this.nextSlot,
      imported: this.localMap.get(importedKey) === "1",
      legacy: this.legacy,
      memory: [...this.memoryTabs],
      lastSaved: this.lastSaved,
    };
  }

  async dispose(): Promise<void> {
    const runtimes = [...this.tabs.values()].map((entry) => entry.runtime);
    this.tabs.clear();
    this.heldLocks.clear();
    for (const runtime of runtimes) await runtime.dispose();
  }
}

let harness = new ProjectDraftsHarness();

export const driver: Driver & AsyncDisposable = {
  reset: async () => {
    await harness.dispose();
    harness = new ProjectDraftsHarness();
  },
  dispatch: (_key, event: Event) => harness.dispatch(event),
  observe: () => Promise.resolve(harness.observe()),
  [Symbol.asyncDispose]: () => harness.dispose(),
};

export const options: Options = { keys: ["drafts"] };
