// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { CopyButton } from "../src/components/CopyButton.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previous = environment.IS_REACT_ACT_ENVIRONMENT;
let root: Root | undefined;

function show(node: ReactNode) {
  act(() => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

beforeAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.replaceChildren();
});

afterAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = previous;
});

it("a restAfter that is not a usable delay rests after the default instead of never or at once", async () => {
  const originalTimeout = AbortSignal.timeout.bind(AbortSignal);
  let requested: number | undefined;
  let restController: AbortController | undefined;
  Object.assign(AbortSignal, {
    timeout: (ms: number) => {
      requested = ms;
      restController = new AbortController();
      return restController.signal;
    },
  });
  try {
    const host = show(
      <CopyButton text="slop-value" label="Copy value" restAfter={Number.POSITIVE_INFINITY} onCopy={() => Promise.resolve()} />,
    );
    const button = host.querySelector<HTMLButtonElement>("button")!;
    await act(async () => {
      button.click();
      await Promise.resolve();
    });
    expect(button.getAttribute("data-copy")).toBe("Copied");
    expect(requested).toBe(2000);
    act(() => {
      restController?.abort();
    });
    expect(button.getAttribute("data-copy")).toBe("Ready");
  } finally {
    Object.assign(AbortSignal, { timeout: originalTimeout });
  }
});
