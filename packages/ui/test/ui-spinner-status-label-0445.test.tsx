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

it("keeps the status role and names a blank label", () => {
  const host = show(<Spinner label=" " role="presentation" aria-label="" />);
  const spinner = host.querySelector('[role="status"]');
  expect(spinner?.getAttribute("aria-label")).toBe("Loading");
  expect(host.querySelector('[role="presentation"]')).toBeNull();
});
