// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { ProjectCard } from "../src/components/ProjectCard.tsx";

beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => { document.body.replaceChildren(); });

function show(node: ReactNode) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => { root.render(node); });
  return host;
}

it("falls back to the initial for a blank image and shows zero lines and tags", () => {
  const host = show(<ProjectCard name="Umia Protocol" image="   " lines={0} />);
  expect(host.querySelector("img")).toBeNull();
  expect(host.textContent).toContain("U");
  expect(host.textContent).toContain("Umia Protocol");
  expect(host.textContent).toContain("0");
  const tagged = show(<ProjectCard name="Umia Protocol" tags={0} />);
  expect(tagged.textContent).toContain("0");
});
