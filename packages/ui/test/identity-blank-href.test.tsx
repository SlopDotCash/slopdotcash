// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { Identity } from "../src/components/Identity.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previous = environment.IS_REACT_ACT_ENVIRONMENT;
let root: Root | undefined;

function show(node: ReactNode) {
  act(() => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

beforeAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.replaceChildren();
});

afterAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = previous;
});

it("shows the login as a name, not a link, when the href is blank", () => {
  const host = show(<Identity login="octocat" href="   " />);
  expect(host.querySelector("a")).toBeNull();
  expect(host.textContent).toContain("octocat");
});

it("still links the login when the href names a page", () => {
  const host = show(<Identity login="octocat" href="/people/octocat" />);
  expect(host.querySelector("a")?.getAttribute("href")).toBe("/people/octocat");
});
