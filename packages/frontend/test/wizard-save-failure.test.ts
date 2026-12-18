// spec/frontend/projectDrafts.md, "Each saved setup draft has a strictly greater revision than the record it replaces"
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { wizardStore } from "../src/screens/setup/proposal/wizard.ts";

describe("a setup draft save that fails", () => {
  it("stops showing as saving and reports the failure instead of hanging", async () => {
    const saver = { save: () => Effect.fail(new Error("storage unavailable")) } as unknown as Parameters<typeof wizardStore>[2];
    const store = wizardStore(null, "", saver);
    store.update((wizard) => ({ ...wizard, step: 1 }));
    expect(store.get().saving).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(store.get().saving).toBe(false);
    expect(store.get().saveFailed).toBe(true);
  });
});
