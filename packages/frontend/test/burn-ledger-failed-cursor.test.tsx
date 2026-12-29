// @vitest-environment happy-dom
// spec/frontend/recordPages.md, "A failed record read shows unavailable with retry and never empty receipts, and remount drops pending answers"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { BurnLedgerFailed } from "../src/screens/public/BurnLedger.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("a failed older page still offers the newest transactions (spec/frontend/recordPages.md, \"A failed record read shows unavailable with retry and never empty receipts, and remount drops pending answers\")", () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(<BurnLedgerFailed cursor="not-a-cursor" onRetry={() => {}} />);
  });
  const newest = [...host.querySelectorAll("a")].find((link) => link.textContent === "Newest transactions");
  expect(newest?.getAttribute("href")).toBe("/buyback");
  act(() => {
    root.render(<BurnLedgerFailed cursor={undefined} onRetry={() => {}} />);
  });
  expect([...host.querySelectorAll("a")].some((link) => link.textContent === "Newest transactions")).toBe(false);
  act(() => {
    root.unmount();
  });
  host.remove();
});
