// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { SiteFooter } from "../src/components/SiteFooter.tsx";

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

it("carries no empty navigation landmark", () => {
  const empty = show(<SiteFooter brand={<span>Slop</span>} />);
  expect(empty.querySelector("nav")).toBeNull();
  expect(empty.querySelector("footer")?.textContent).toBe("Slop");
  const blank = show(<SiteFooter label=" ">{""}</SiteFooter>);
  expect(blank.querySelector("nav")).toBeNull();
  const links = show(
    <SiteFooter label=" ">
      <a href="/docs">Docs</a>
    </SiteFooter>,
  );
  expect(links.querySelector("nav")?.getAttribute("aria-label")).toBe("Community");
  expect(links.querySelector("nav a")?.textContent).toBe("Docs");
});
