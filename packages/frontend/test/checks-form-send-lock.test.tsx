// @vitest-environment happy-dom
// spec/slopbot/humanChecks.md, "Story: Ask for a hands-on check that only a person can do"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { DeliverForm, DisputeForm, RequestForm } from "../src/screens/checks/ChecksPage.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const shared = (busy: boolean) =>
  ({ section: {}, actor: "7", wallet: undefined, busy, act: () => {}, setNotice: () => {}, reload: () => {} }) as never;
const check = { kind: "ManualQa" } as never;

it("locks the check request, delivery and dispute fields while a send is in flight", () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const render = (busy: boolean) => {
    act(() => {
      root.render(
        <>
          <RequestForm shared={shared(busy)} shareBps={8000} />
          <DeliverForm shared={shared(busy)} check={check} />
          <DisputeForm shared={shared(busy)} check={check} />
        </>,
      );
    });
  };
  render(false);
  const fields = [...host.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input, textarea, select")];
  expect(fields.length).toBeGreaterThan(10);
  expect(fields.every((field) => !field.disabled)).toBe(true);
  render(true);
  expect(fields.every((field) => field.disabled)).toBe(true);
  act(() => {
    root.unmount();
  });
  host.remove();
});
