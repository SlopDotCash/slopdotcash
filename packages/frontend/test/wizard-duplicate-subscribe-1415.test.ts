import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { wizardStore } from "../src/screens/setup/proposal/wizard.ts";

describe("wizardStore subscriptions", () => {
  it("keeps a duplicate subscription alive after the first unsubscribe", () => {
    const saver = { save: () => Effect.succeed({ saving: false, failed: false }) } as never;
    const store = wizardStore(null, "", saver);
    let calls = 0;
    const notify = () => { calls += 1; };
    const first = store.subscribe(notify);
    const second = store.subscribe(notify);
    first();
    store.update((wizard) => ({ ...wizard, referrer: "a" }));
    expect(calls).toBe(1);
    second();
    store.update((wizard) => ({ ...wizard, referrer: "b" }));
    expect(calls).toBe(1);
  });
});
