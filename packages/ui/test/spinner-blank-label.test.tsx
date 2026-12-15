// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { Spinner } from "../src/components/Spinner.tsx";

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

it("names a spinner whose label is blank", () => {
  const host = show(<Spinner label="   " />);
  const spinner = host.querySelector('[role="status"]')!;
  expect(spinner.getAttribute("aria-label")).toBe("Loading");
  expect(spinner.getAttribute("aria-hidden")).not.toBe("true");
});

it("keeps a caller's aria-label, and falls back when it is blank", () => {
  const named = show(<Spinner label="Saving" aria-label="Uploading" />);
  expect(named.querySelector('[role="status"]')!.getAttribute("aria-label")).toBe("Uploading");
  const blank = show(<Spinner label="Saving" aria-label="" />);
  expect(blank.querySelector('[role="status"]')!.getAttribute("aria-label")).toBe("Saving");
});
