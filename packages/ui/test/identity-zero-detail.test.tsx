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

it("shows a zero detail instead of dropping it", () => {
  const host = show(<Identity login="octocat" detail={0} />);
  expect(host.textContent).toContain("octocat0");
});

it("leaves a false or empty detail out", () => {
  const host = show(<Identity login="octocat" detail={false} />);
  expect(host.textContent).not.toContain("0");
  const empty = show(<Identity login="octocat" detail="" />);
  expect(empty.textContent).toBe(host.textContent);
});
