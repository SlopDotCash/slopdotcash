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
});
