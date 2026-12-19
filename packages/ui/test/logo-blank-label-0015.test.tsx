// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Logo } from "../src/components/Logo.tsx";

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

it("names the mark when the label is blank and trims a padded wordmark", () => {
  const blank = show(<Logo label=" " />);
  expect(blank.querySelector("svg")?.getAttribute("aria-label")).toBe("Slop");
  const wordmark = show(<Logo label=" " wordmark />);
  expect(wordmark.textContent).toBe("Slop");
  const padded = show(<Logo label=" slop.cash " wordmark />);
  expect(padded.textContent).toBe("slop.cash");
  const leading = show(<Logo label=".cash" wordmark />);
  expect(leading.textContent).toBe(".cash");
});
