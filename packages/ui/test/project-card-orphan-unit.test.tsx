// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { ProjectCard } from "../src/components/ProjectCard.tsx";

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

it("a unit with no amount to count is not shown, with or without tags", () => {
  const tagged = show(<ProjectCard name="Umia" unit="/mo" tags={<span>Open</span>} />);
  expect(tagged.textContent).toContain("Open");
  expect(tagged.textContent).not.toContain("/mo");

  const blank = show(<ProjectCard name="Umia" amount="   " unit="/mo" tags={<span>Open</span>} />);
  expect(blank.textContent).toContain("Open");
  expect(blank.textContent).not.toContain("/mo");

  const counted = show(<ProjectCard name="Umia" amount="$1k" unit="/mo" />);
  expect(counted.textContent).toContain("$1k /mo");
});
