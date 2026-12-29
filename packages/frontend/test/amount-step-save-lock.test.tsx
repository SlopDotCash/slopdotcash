// @vitest-environment happy-dom
// spec/frontend/fundPool.md, "Saving the amount changes the reward alone"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { AmountStep } from "../src/screens/funding/pool/AmountStep.tsx";
import { manifest } from "../src/screens/setup/update/fixtures.ts";
import { managedOf } from "../src/screens/setup/update/revision.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("locks the amount fields while a save is in flight", () => {
  const managed = managedOf(2, manifest);
  if (managed === undefined) throw new Error("fixture manifest does not decode");
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const render = (saving: boolean) => {
    act(() => {
      root.render(<AmountStep managed={managed} nowMs={Date.parse("2026-12-29T02:00:00Z")} saving={saving} onSave={() => {}} onCancel={() => {}} />);
    });
  };
  render(false);
  const amount = host.querySelector<HTMLInputElement>('input[name="monthlyPool"]');
  if (amount === null) throw new Error("amount field missing");
  expect(amount.disabled).toBe(false);
  render(true);
  expect(amount.disabled).toBe(true);
  const selects = [...host.querySelectorAll<HTMLSelectElement>("form select")];
  expect(selects.length).toBeGreaterThan(0);
  expect(selects.every((select) => select.disabled)).toBe(true);
  act(() => {
    root.unmount();
  });
  host.remove();
});
