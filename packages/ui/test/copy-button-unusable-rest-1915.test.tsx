// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { CopyButton } from "../src/components/CopyButton.tsx";

beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => { document.body.replaceChildren(); });

function show(node: ReactNode) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => { root.render(node); });
  return host;
}

it("still shows Copied when the rest delay is not a usable number", async () => {
  const host = show(<CopyButton text="slop-value" label="Copy value" restAfter={Number.NaN} onCopy={() => Promise.resolve()} />);
  const button = host.querySelector<HTMLButtonElement>("button")!;
  await act(async () => {
    button.click();
    await Promise.resolve();
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
  expect(button.getAttribute("data-copy")).toBe("Copied");
});
