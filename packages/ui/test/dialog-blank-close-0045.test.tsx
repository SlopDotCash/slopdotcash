// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../src/components/Dialog.tsx";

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

it("names the close button and the dialog when their words are blank", () => {
  show(
    <Dialog open>
      <DialogContent closeLabel=" ">
        <DialogTitle> </DialogTitle>
        <DialogDescription> </DialogDescription>
      </DialogContent>
    </Dialog>,
  );
  expect(document.body.querySelector("h2")?.textContent).toBe("Dialog");
  expect(document.body.querySelector("p")).toBeNull();
  const buttons = [...document.body.querySelectorAll("button")];
  expect(buttons.some((button) => button.getAttribute("aria-label") === "Close")).toBe(true);
});

it("uses padded dialog words trimmed", () => {
  show(
    <Dialog open>
      <DialogContent closeLabel=" Dismiss ">
        <DialogTitle> Settings </DialogTitle>
        <DialogDescription> Choose a name. </DialogDescription>
      </DialogContent>
    </Dialog>,
  );
  expect(document.body.querySelector("h2")?.textContent).toBe("Settings");
  expect(document.body.querySelector("p")?.textContent).toBe("Choose a name.");
  const buttons = [...document.body.querySelectorAll("button")];
  expect(buttons.some((button) => button.getAttribute("aria-label") === "Dismiss")).toBe(true);
});
