// @vitest-environment happy-dom
// spec/frontend/projectDrafts.md, "The legacy setup draft is imported once and the store falls back to memory when storage or locks are unavailable"
import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { PageRuntime } from "../src/app/runtime.vibe";
import type { DraftSaver } from "../src/flows/projects/draftStore.vibe";
import { useWizardStore } from "../src/screens/setup/proposal/wizard.ts";
import { useEditStore } from "../src/screens/setup/update/editStore.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const openers = vi.hoisted(() => ({ proposal: vi.fn(), update: vi.fn() }));

vi.mock("../src/screens/setup/proposal/draft.vibe", () => ({ openProposalDraft: openers.proposal }));
vi.mock("../src/screens/setup/update/actions.vibe", () => ({ openUpdateDraft: openers.update }));

const saver = {
  view: () => Effect.succeed({ payload: null, saving: false, failed: false }),
  save: () => Effect.succeed({ payload: null, saving: false, failed: false }),
} as unknown as DraftSaver;

const makeRuntime = () =>
  ({
    runPromise: (effect: Effect.Effect<unknown, unknown>) => Effect.runPromise(effect),
  }) as unknown as PageRuntime;

async function mount(element: React.ReactNode) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(() => Promise.resolve(root.render(element)));
  return {
    text: () => host.textContent ?? "",
    leave: async () => {
      await act(() => Promise.resolve(root.unmount()));
      host.remove();
    },
  };
}

it("opens the proposal draft again on return after a failed attempt", async () => {
  openers.proposal.mockReset();
  openers.proposal.mockReturnValueOnce(Effect.fail(new Error("open failed"))).mockReturnValue(Effect.succeed(saver));
  const runtime = makeRuntime();
  function Probe() {
    return <div>{useWizardStore(runtime, "") ? "ready" : "waiting"}</div>;
  }
  let page = await mount(<Probe />);
  await vi.waitFor(() => expect(openers.proposal).toHaveBeenCalledTimes(1));
  expect(page.text()).toBe("waiting");
  await page.leave();

  page = await mount(<Probe />);
  await vi.waitFor(() => expect(page.text()).toBe("ready"));
  expect(openers.proposal).toHaveBeenCalledTimes(2);
  await page.leave();
});

it("opens the update draft again on return after a failed attempt", async () => {
  openers.update.mockReset();
  openers.update.mockReturnValueOnce(Effect.fail(new Error("open failed"))).mockReturnValue(Effect.succeed(saver));
  const runtime = makeRuntime();
  function Probe() {
    return <div>{useEditStore(runtime, "draft-open-retry") ? "ready" : "waiting"}</div>;
  }
  let page = await mount(<Probe />);
  await vi.waitFor(() => expect(openers.update).toHaveBeenCalledTimes(1));
  expect(page.text()).toBe("waiting");
  await page.leave();

  page = await mount(<Probe />);
  await vi.waitFor(() => expect(page.text()).toBe("ready"));
  expect(openers.update).toHaveBeenCalledTimes(2);
  await page.leave();
});
