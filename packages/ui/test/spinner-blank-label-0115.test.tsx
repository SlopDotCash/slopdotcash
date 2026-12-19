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

it("says what is loading when its words are blank", () => {
  const blank = show(<Spinner label=" " size={" LG " as never} />);
  expect(blank.querySelector("svg")?.getAttribute("role")).toBe("status");
  expect(blank.querySelector("svg")?.getAttribute("aria-label")).toBe("Loading");
  expect(blank.querySelector("svg")?.getAttribute("class")).toContain("size-8");
  const overridden = show(<Spinner label="Waiting" aria-label=" " />);
  expect(overridden.querySelector("svg")?.getAttribute("aria-label")).toBe("Waiting");
  const padded = show(<Spinner label=" Waiting for wallet " />);
  expect(padded.querySelector("svg")?.getAttribute("aria-label")).toBe("Waiting for wallet");
});
