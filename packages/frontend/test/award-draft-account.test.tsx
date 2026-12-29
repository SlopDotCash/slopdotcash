// @vitest-environment happy-dom
// spec/frontend/composition.md, "Account changes erase drafts and preserve every child invariant"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { managing, proposedMonth } from "../src/screens/funding/awards/fixtures.ts";
import { MonthPanel } from "../src/screens/funding/awards/MonthPanel.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function fill(element: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
}

it("erases allocation drafts when the account changes", () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const render = (actor: string) => {
    act(() => {
      root.render(
        <MonthPanel
          actor={actor}
          view={proposedMonth}
          state={managing}
          onSave={() => Promise.resolve(true)}
          onFinalize={() => {}}
          onAutomaticChange={() => {}}
          onReserve={() => {}}
        />,
      );
    });
  };
  render("101");
  const amount = host.querySelector<HTMLInputElement>("li input");
  if (amount === null) throw new Error("allocation field missing");
  act(() => {
    fill(amount, "500");
  });
  expect(amount.value).toBe("500");
  render("202");
  const next = host.querySelector<HTMLInputElement>("li input");
  expect(next?.value).toBe("600");
  act(() => {
    root.unmount();
  });
  host.remove();
});
