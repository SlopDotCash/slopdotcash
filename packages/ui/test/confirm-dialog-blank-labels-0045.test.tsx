// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { ConfirmDialog } from "../src/components/ConfirmDialog.tsx";

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});

afterEach(() => {
  document.body.replaceChildren();
});

function show(node: ReactNode) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(node);
  });
  return host;
}

it("names the step and its buttons when their words are blank", () => {
  show(
    <ConfirmDialog state={{ phase: "Refused" } as never} onSend={() => {}} title=" " confirmLabel=" " cancelLabel=" " reason=" ">
      Are you sure?
    </ConfirmDialog>,
  );
  expect(document.body.querySelector("h2")?.textContent).toBe("Confirm");
  const buttons = [...document.body.querySelectorAll("button")].map((button) => button.textContent);
  expect(buttons).toContain("Cancel");
  expect(buttons).toContain("Confirm");
  expect(document.body.textContent).toContain("The work was refused.");
});

it("uses padded confirmation words trimmed", () => {
  show(
    <ConfirmDialog state={{ phase: "Refused" } as never} onSend={() => {}} title=" Delete it? " confirmLabel=" Delete " cancelLabel=" Keep " reason=" It is in use. ">
      This cannot be undone.
    </ConfirmDialog>,
  );
  expect(document.body.querySelector("h2")?.textContent).toBe("Delete it?");
  const buttons = [...document.body.querySelectorAll("button")].map((button) => button.textContent);
  expect(buttons).toContain("Keep");
  expect(buttons).toContain("Delete");
  expect(document.body.textContent).toContain("It is in use.");
});
