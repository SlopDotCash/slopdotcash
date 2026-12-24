import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { editStore } from "../src/screens/setup/update/editStore.ts";

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

describe("editStore save results", () => {
  it("ignores a slow earlier save landing after the latest one", async () => {
    const resolvers: Array<(shown: { saving: boolean; failed: boolean }) => void> = [];
    const saver = {
      save: () => Effect.promise(() => new Promise<{ saving: boolean; failed: boolean }>((resolve) => resolvers.push(resolve))),
    };
    const store = editStore(null, saver as never);
    store.update(() => ({ fields: { headline: "One" }, baseRevision: null }));
    store.update(() => ({ fields: { headline: "Two" }, baseRevision: null }));
    expect(resolvers).toHaveLength(2);
    resolvers[1]?.({ saving: false, failed: false });
    await flush();
    expect(store.get().saving).toBe(false);
    expect(store.get().saveFailed).toBe(false);
    resolvers[0]?.({ saving: false, failed: true });
    await flush();
    expect(store.get().saving).toBe(false);
    expect(store.get().saveFailed).toBe(false);
    expect(store.get().edit.fields?.headline).toBe("Two");
  });
});
