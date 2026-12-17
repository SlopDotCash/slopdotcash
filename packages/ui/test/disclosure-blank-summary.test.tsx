// @vitest-environment happy-dom
// spec/ui/controls.md, "A disclosure opens and closes from its trigger and never hides what a decision rests on"
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { Disclosure } from "../src/components/Disclosure.tsx";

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

it("names the trigger when the summary is blank, and keeps a real summary as given", () => {
  const blank = show(<Disclosure summary="   ">Earlier cycles</Disclosure>);
  expect(blank.querySelector("button")?.textContent).toBe("Details");

  const empty = show(<Disclosure summary="">Earlier cycles</Disclosure>);
  expect(empty.querySelector("button")?.textContent).toBe("Details");

  const named = show(<Disclosure summary="Earlier cycles">October 2026</Disclosure>);
  expect(named.querySelector("button")?.textContent).toBe("Earlier cycles");
});
