// @vitest-environment happy-dom
// spec/ui/copy.md, "Story: Copy a value and know whether it worked"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { CopyButton } from "../src/components/CopyButton.tsx";

it("copies and rests with a rest delay that is not a finite whole number", async () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(<CopyButton text="slop-value" label="Copy value" restAfter={Number.NaN} onCopy={() => Promise.resolve()} />);
  });
  const button = host.querySelector<HTMLButtonElement>("button")!;
  await act(async () => {
    button.click();
    await Promise.resolve();
  });
  expect(button.getAttribute("data-copy")).toBe("Copied");
  act(() => {
    root.unmount();
  });
});
