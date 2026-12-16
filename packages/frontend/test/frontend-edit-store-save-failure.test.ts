// spec/frontend/projectDrafts.md, "Each saved setup draft has a strictly greater revision than the record it replaces"
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { editStore } from "../src/screens/setup/update/editStore.ts";

describe("editStore", () => {
  it("a saver that fails outright stops saving and shows the failure", async () => {
    const saver = { save: () => Effect.fail(new Error("storage refused")) } as unknown as Parameters<typeof editStore>[1];
    const store = editStore(null, saver);
    store.update((edit) => ({ ...edit, fields: { headline: "Changed" } }));
    expect(store.get().saving).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(store.get()).toMatchObject({ saving: false, saveFailed: true });
  });
});
