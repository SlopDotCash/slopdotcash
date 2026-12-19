// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Spinner } from "../src/components/Spinner.tsx";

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

it("announces loading when its label is blank", () => {
  const host = show(<Spinner label=" " role="img" aria-label="Elsewhere" />);
  expect(host.querySelector('[role="status"]')?.getAttribute("aria-label")).toBe("Loading");
  const padded = show(<Spinner label=" Loading projects " />);
  expect(padded.querySelector('[role="status"]')?.getAttribute("aria-label")).toBe("Loading projects");
});
