// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { CopyButton } from "../src/components/CopyButton.tsx";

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

it("names a copy button whose label and state words are blank", () => {
  const host = show(
    <>
      <CopyButton text="a" label=" " aria-label="" />
      <CopyButton text="b" variant="labeled" label=" Copy token " labels={{ ready: " ", copied: " ", failed: " " }} />
    </>,
  );
  const buttons = [...host.querySelectorAll("button")];
  expect(buttons[0]?.getAttribute("aria-label")).toBe("Copy");
  expect(buttons[1]?.getAttribute("aria-label")).toBe("Copy token");
  expect(buttons[1]?.textContent).toContain("Copy");
});
