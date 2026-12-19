// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Identity } from "../src/components/Identity.tsx";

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

it("shows no link or detail line for blank values", () => {
  const host = show(<Identity login="octocat" href=" " detail="   " />);
  expect(host.textContent).toContain("octocat");
  expect(host.querySelector("a")).toBeNull();
  expect(host.querySelector(".truncate")).toBeNull();
});
