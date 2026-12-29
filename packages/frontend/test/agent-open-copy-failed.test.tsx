// @vitest-environment happy-dom
// spec/frontend/presentation.md, "Agent shortcuts sit beside the generic agent setup and opening one also copies the prompt"; spec/ui/copy.md, "Copying starts from ready and reports the browser's answer"
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentPrompt } from "../src/screens/home/AgentPrompt.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
environment.IS_REACT_ACT_ENVIRONMENT = true;

describe("agent shortcut copy", () => {
  let root: Root | undefined;
  let container: HTMLDivElement | undefined;

  afterEach(async () => {
    await act(() => Promise.resolve().then(() => root?.unmount()));
    container?.remove();
    root = undefined;
    container = undefined;
  });

  it("reports a refused copy when an agent shortcut opens", async () => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    const onCopy = vi.fn(() => Promise.reject(new Error("denied")));
    await act(() =>
      Promise.resolve().then(() => root?.render(<AgentPrompt openIn prompt="Read the skill and follow it." origin="https://slop.cash" onCopy={onCopy} />)),
    );
    const link = container.querySelector<HTMLAnchorElement>('a[title="Meta Muse"]');
    expect(link).not.toBeNull();
    link?.addEventListener("click", (event) => event.preventDefault());
    await act(() => Promise.resolve().then(() => link?.click()));
    await act(() => Promise.resolve());
    expect(onCopy).toHaveBeenCalledWith("Read the skill and follow it.");
    expect(container.textContent).toContain("The prompt could not be copied.");
  });
});
