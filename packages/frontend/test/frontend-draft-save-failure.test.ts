// spec/frontend/projectDrafts.md, "Each saved setup draft has a strictly greater revision than the record it replaces"
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { editStore } from "../src/screens/setup/update/editStore.ts";

describe("setup draft store", () => {
  it("shows a failed save instead of staying in the saving state", async () => {
    const saver = { save: () => Effect.fail(new Error("offline")) } as never;
    const store = editStore(null, saver);
    store.update(() => ({ fields: { name: "x" }, baseRevision: 1 }));
    expect(store.get().saving).toBe(true);
    await Effect.runPromise(Effect.yieldNow());
    expect(store.get().saving).toBe(false);
    expect(store.get().saveFailed).toBe(true);
  });

  it("ignores a superseded save that rejects after the latest save succeeds", async () => {
    let rejectFirst!: () => void;
    let resolveSecond!: () => void;
    let calls = 0;
    const saver = {
      save: () => {
        calls += 1;
        return calls === 1
          ? Effect.async<never, Error>((resume) => {
              rejectFirst = () => resume(Effect.fail(new Error("offline")));
            })
          : Effect.async<{ saving: boolean; failed: boolean }>((resume) => {
              resolveSecond = () => resume(Effect.succeed({ saving: false, failed: false }));
            });
      },
    } as never;
    const store = editStore(null, saver);
    store.update(() => ({ fields: { name: "x" }, baseRevision: 1 }));
    store.update(() => ({ fields: { name: "y" }, baseRevision: 1 }));
    resolveSecond();
    await Effect.runPromise(Effect.yieldNow());
    expect(store.get().saving).toBe(false);
    expect(store.get().saveFailed).toBe(false);
    rejectFirst();
    await Effect.runPromise(Effect.yieldNow());
    expect(store.get().saving).toBe(false);
    expect(store.get().saveFailed).toBe(false);
  });

  it("ignores a superseded save that succeeds after the latest save fails", async () => {
    let resolveFirst!: () => void;
    let rejectSecond!: () => void;
    let calls = 0;
    const saver = {
      save: () => {
        calls += 1;
        return calls === 1
          ? Effect.async<{ saving: boolean; failed: boolean }>((resume) => {
              resolveFirst = () => resume(Effect.succeed({ saving: false, failed: false }));
            })
          : Effect.async<never, Error>((resume) => {
              rejectSecond = () => resume(Effect.fail(new Error("offline")));
            });
      },
    } as never;
    const store = editStore(null, saver);
    store.update(() => ({ fields: { name: "x" }, baseRevision: 1 }));
    store.update(() => ({ fields: { name: "y" }, baseRevision: 1 }));
    rejectSecond();
    await Effect.runPromise(Effect.yieldNow());
    expect(store.get().saving).toBe(false);
    expect(store.get().saveFailed).toBe(true);
    resolveFirst();
    await Effect.runPromise(Effect.yieldNow());
    expect(store.get().saving).toBe(false);
    expect(store.get().saveFailed).toBe(true);
  });
});
