// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { StatusIcon } from "../src/components/Status.tsx";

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

it("keeps an icon named by aria-labelledby in the accessibility tree", () => {
  const host = show(
    <>
      <span id="done-name">Done</span>
      <StatusIcon icon="Check" role="img" aria-labelledby="done-name" />
    </>,
  );
  const icon = host.querySelector("svg")!;
  expect(icon.getAttribute("aria-labelledby")).toBe("done-name");
  expect(icon.getAttribute("aria-hidden")).toBeNull();
});

it("treats a blank aria-label as no name, so the icon stays decorative", () => {
  const host = show(<StatusIcon icon="Check" aria-label="   " />);
  expect(host.querySelector("svg")!.getAttribute("aria-hidden")).toBe("true");
});

it("keeps an icon named by aria-label in the accessibility tree", () => {
  const host = show(<StatusIcon icon="Check" role="img" aria-label="Done" />);
  expect(host.querySelector("svg")!.getAttribute("aria-hidden")).toBeNull();
});
