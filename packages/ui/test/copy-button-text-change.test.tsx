// @vitest-environment happy-dom
// spec/ui/copy.md, "Success settles back to ready; failure stays until the next attempt"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { CopyButton } from "../src/index.ts";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };

beforeAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  document.body.replaceChildren();
});

it("a copied status does not stick to a new text", async () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  try {
    act(() => {
      root.render(<CopyButton text="first-secret" label="Copy secret" onCopy={() => Promise.resolve()} />);
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>("button")?.click();
      await Promise.resolve();
    });
    expect(host.querySelector("button")?.getAttribute("data-copy")).toBe("Copied");
    act(() => {
      root.render(<CopyButton text="second-secret" label="Copy secret" onCopy={() => Promise.resolve()} />);
    });
    expect(host.querySelector("button")?.getAttribute("data-copy")).toBe("Ready");
    expect(host.querySelector('[role="status"]')?.textContent).toBe("");
  } finally {
    act(() => {
      root.unmount();
    });
  }
});
