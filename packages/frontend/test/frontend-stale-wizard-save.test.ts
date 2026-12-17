import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
vi.mock("react", () => ({ useSyncExternalStore: (_subscribe: never, get: () => unknown) => get() }));
vi.mock("../src/screens/setup/proposal/form.ts", () => ({
  draftPayload: (wizard: { payload: string }) => wizard.payload,
  restoredWizard: () => ({ payload: "initial" }),
  withPriorStep: (wizard: unknown) => wizard,
  withReferrer: (wizard: unknown) => wizard,
}));
import { wizardStore } from "../src/screens/setup/proposal/wizard.ts";
describe("stale wizard save", () => {
  it("an older save finishing last does not overwrite the newer save state", async () => {
    const pending: Array<{ payload: string | null; resolve: (shown: { saving: boolean; failed: boolean }) => void }> = [];
    const saver = {
      save: (payload: string | null) =>
        Effect.promise(
          () =>
            new Promise<{ saving: boolean; failed: boolean }>((resolve) => {
              pending.push({ payload, resolve });
            }),
        ),
    };
    const store = wizardStore("initial", "", saver as never);
    store.update(() => ({ payload: "a" }) as never);
    store.update(() => ({ payload: "b" }) as never);
    pending[1]?.resolve({ saving: false, failed: false });
    await new Promise((resolve) => setTimeout(resolve, 0));
    pending[0]?.resolve({ saving: false, failed: true });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(store.get().saving).toBe(false);
    expect(store.get().saveFailed).toBe(false);
  });
});
