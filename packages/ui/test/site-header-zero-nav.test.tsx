// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { SiteHeader } from "../src/components/SiteHeader.tsx";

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

it("shows a zero nav instead of dropping it", () => {
  const host = show(<SiteHeader brand="Slop" nav={0} />);
  expect(host.textContent).toBe("Slop0");
});

it("leaves a false or empty nav out", () => {
  const host = show(<SiteHeader brand="Slop" nav={false} />);
  expect(host.textContent).toBe("Slop");
  const empty = show(<SiteHeader brand="Slop" nav="" />);
  expect(empty.textContent).toBe("Slop");
});
