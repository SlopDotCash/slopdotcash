// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Button } from "../src/components/Button.tsx";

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

it("leaves a blank aria-label out and trims a padded one", () => {
  const host = show(
    <>
      <Button aria-label=" ">Save</Button>
      <Button aria-label=" Save now ">Save</Button>
      <Button asChild aria-label=" ">
        <a href="/go" aria-label="Go there">
          Go
        </a>
      </Button>
    </>,
  );
  const buttons = [...host.querySelectorAll("button")];
  expect(buttons[0]?.hasAttribute("aria-label")).toBe(false);
  expect(buttons[0]?.textContent).toBe("Save");
  expect(buttons[1]?.getAttribute("aria-label")).toBe("Save now");
  expect(host.querySelector("a")?.getAttribute("aria-label")).toBe("Go there");
});
