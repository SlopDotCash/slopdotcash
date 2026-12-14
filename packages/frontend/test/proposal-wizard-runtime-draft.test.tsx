// @vitest-environment happy-dom
// spec/frontend/projectDrafts.md, "A project setup draft belongs to one live document slot that a duplicated tab cannot take"
import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import type { PageRuntime } from "../src/app/runtime.vibe";
import type { DraftSaver } from "../src/flows/projects/draftStore.vibe";
import { useWizardStore } from "../src/screens/setup/proposal/wizard.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function page(name: string) {
  let opened = 0;
  const payload = JSON.stringify({ proposal: { name }, step: 0, referrer: null });
  const saver = {
    view: () => Effect.succeed({ payload, saving: false, failed: false }),
    save: (next: string | null) => Effect.succeed({ payload: next, saving: false, failed: false }),
  } as unknown as DraftSaver;
  const runtime = {
    runPromise: () => {
      opened += 1;
      return Promise.resolve(saver);
    },
  } as unknown as PageRuntime;
  const container = document.createElement("div");
  const root = createRoot(container);
  function Setup() {
    return useWizardStore(runtime, "")?.get().wizard.proposal.name ?? "loading";
  }
  return {
    opened: () => opened,
    show: async () => {
      await act(async () => {
        root.render(<Setup />);
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 0);
        });
      });
      return container.textContent;
    },
    close: async () => {
      await act(async () => {
        root.unmount();
      });
    },
  };
}

it("opens the proposal draft through each page runtime instead of reusing the first runtime's saver", async () => {
  const first = page("First runtime draft");
  expect(await first.show()).toBe("First runtime draft");
  expect(first.opened()).toBe(1);
  await first.close();

  const second = page("Second runtime draft");
  expect(await second.show()).toBe("Second runtime draft");
  expect(second.opened()).toBe(1);
  await second.close();
});
