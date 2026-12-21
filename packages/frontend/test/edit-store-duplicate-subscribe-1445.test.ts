import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { editStore } from "../src/screens/setup/update/editStore.ts";

describe("editStore subscribe", () => {
  it("keeps a duplicate subscription live after the first unsubscribe", () => {
    const saver = { save: () => Effect.succeed({ saving: false, failed: false }) };
    const store = editStore(null, saver as never);
    const notify = vi.fn();
    const first = store.subscribe(notify);
    const second = store.subscribe(notify);
    first();
    store.update(() => ({ fields: { headline: "One" }, baseRevision: null }));
    expect(notify).toHaveBeenCalled();
    second();
    notify.mockClear();
    store.update(() => ({ fields: { headline: "Two" }, baseRevision: null }));
    expect(notify).not.toHaveBeenCalled();
  });
});
