// @vitest-environment happy-dom
// spec/security/cases.md, "A technical decision records the finding, duplicate identity and relatedness"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { ActionForm, type Sent } from "../src/screens/security/cases/ActionForm.tsx";
import { maintainerCase } from "../src/screens/security/cases/fixtures.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("locks the case action fields while a send is in flight", async () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  let release: (sent: Sent) => void = () => {};
  const held = new Promise<Sent>((resolve) => {
    release = resolve;
  });
  act(() => {
    root.render(<ActionForm action="decide" record={maintainerCase} onSend={() => held} />);
  });
  const controls = () => [...host.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea")];
  const checkboxes = () => [...host.querySelectorAll<HTMLButtonElement>("button[role='checkbox']")];
  expect(controls().length).toBeGreaterThan(3);
  expect(checkboxes().length).toBeGreaterThan(0);
  expect(controls().every((control) => !control.disabled)).toBe(true);
  expect(checkboxes().every((box) => !box.disabled)).toBe(true);
  const reason = host.querySelector<HTMLTextAreaElement>("textarea");
  if (reason === null) throw new Error("reason field missing");
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  act(() => {
    setter?.call(reason, "Reproduced against the current report version.");
    reason.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const form = host.querySelector("form");
  if (form === null) throw new Error("form missing");
  act(() => {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  expect(controls().every((control) => control.disabled)).toBe(true);
  expect(checkboxes().every((box) => box.disabled)).toBe(true);
  await act(async () => {
    release({ key: "k-1", error: null });
    await held;
  });
  expect(controls().every((control) => !control.disabled)).toBe(true);
  expect(checkboxes().every((box) => !box.disabled)).toBe(true);
  act(() => {
    root.unmount();
  });
  host.remove();
});
