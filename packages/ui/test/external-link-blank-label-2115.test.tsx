// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { ExternalLink } from "../src/components/ExternalLink.tsx";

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

it("keeps the shown words as the name when the label is blank", () => {
  const blank = show(
    <ExternalLink href="https://example.com" label="  ">
      Example
    </ExternalLink>,
  );
  const blankLink = blank.querySelector("a")!;
  expect(blankLink.getAttribute("aria-label")).toBeNull();
  expect(blankLink.textContent).toBe("Example");
  const named = show(
    <ExternalLink href="https://example.com" label=" Example site ">
      Example
    </ExternalLink>,
  );
  expect(named.querySelector("a")?.getAttribute("aria-label")).toBe("Example site");
});
