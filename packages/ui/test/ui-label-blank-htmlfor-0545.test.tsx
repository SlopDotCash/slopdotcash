// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Label } from "../src/components/Label.tsx";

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

it("leaves a blank label target out and trims a padded one", () => {
  const host = show(
    <>
      <Label htmlFor=" " aria-label=" ">
        One
      </Label>
      <Label htmlFor=" field " aria-label=" Name ">
        Two
      </Label>
    </>,
  );
  const labels = [...host.querySelectorAll("label")];
  expect(labels[0]?.hasAttribute("for")).toBe(false);
  expect(labels[0]?.hasAttribute("aria-label")).toBe(false);
  expect(labels[1]?.getAttribute("for")).toBe("field");
  expect(labels[1]?.getAttribute("aria-label")).toBe("Name");
});
