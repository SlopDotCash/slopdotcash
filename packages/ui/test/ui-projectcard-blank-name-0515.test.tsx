// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { ProjectCard } from "../src/components/ProjectCard.tsx";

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

it("names a blank project and leaves its blank parts out", () => {
  const host = show(
    <>
      <ProjectCard name=" " image=" " description=" " amount=" " unit=" /mo " note=" " />
      <ProjectCard name=" Alpha " description=" Desc " amount=" 10 " unit=" /mo " note=" Note " />
    </>,
  );
  expect(host.querySelector("img")).toBeNull();
  expect(host.textContent).toContain("Unnamed project");
  expect(host.textContent).toContain("Alpha");
  expect(host.textContent).toContain("Desc");
  expect(host.textContent).toContain("10 /mo");
  expect(host.textContent).toContain("Note");
  expect(host.textContent).not.toContain("  Alpha  ");
});
