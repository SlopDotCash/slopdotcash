// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { PageHeader } from "../src/components/PageHeader.tsx";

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

it("shows a zero eyebrow, lead and action instead of dropping them", () => {
  const host = show(<PageHeader title="Cycle" eyebrow={0} lead={0} actions={0} />);
  expect(host.querySelector("h1")?.textContent).toBe("Cycle");
  expect(host.textContent).toBe("0Cycle00");
});

it("leaves an absent, false or empty slot out", () => {
  const host = show(<PageHeader title="Cycle" eyebrow={false} lead="" />);
  expect(host.textContent).toBe("Cycle");
});
