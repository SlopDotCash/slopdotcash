// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { SiteFooter } from "../src/components/SiteFooter.tsx";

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

it("shows a zero brand instead of dropping it", () => {
  const host = show(<SiteFooter brand={0}>Links</SiteFooter>);
  expect(host.textContent).toBe("0Links");
});

it("leaves a false or empty brand out", () => {
  const host = show(<SiteFooter brand={false}>Links</SiteFooter>);
  expect(host.textContent).toBe("Links");
  const empty = show(<SiteFooter brand="">Links</SiteFooter>);
  expect(empty.textContent).toBe("Links");
});
