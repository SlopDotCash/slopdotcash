// spec/frontend/projectDrafts.md, "Each saved setup draft has a strictly greater revision than the record it replaces"
import { Effect } from "effect";
import { describe, expect, test } from "vitest";
import { editStore } from "../src/screens/setup/update/editStore.ts";

describe("edit store saves", () => {
  test("an older save settling does not clear the saving state of a newer save", async () => {
    const resolvers: Array<(shown: { payload: string | null; saving: boolean; failed: boolean }) => void> = [];
    const saver = {
      save: (payload: string | null) =>
        Effect.promise(
          () =>
            new Promise<{ payload: string | null; saving: boolean; failed: boolean }>((resolve) => {
              resolvers.push((shown) => resolve({ ...shown, payload }));
            }),
        ),
    } as never;
    const store = editStore(null, saver);
    store.update(() => ({ fields: { headline: "A" }, baseRevision: 1 }));
    store.update(() => ({ fields: { headline: "B" }, baseRevision: 1 }));
    expect(resolvers).toHaveLength(2);
    resolvers[0]?.({ payload: null, saving: false, failed: true });
    await Promise.resolve();
    await Promise.resolve();
    expect(store.get().saving).toBe(true);
    expect(store.get().saveFailed).toBe(false);
    resolvers[1]?.({ payload: null, saving: false, failed: false });
    await Promise.resolve();
    await Promise.resolve();
    expect(store.get().saving).toBe(false);
    expect(store.get().saveFailed).toBe(false);
  });
});
