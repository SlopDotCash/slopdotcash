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

it("a unit with no amount beside it is not shown on its own", () => {
  const host = show(<ProjectCard name="Feed" unit="/mo" tags={<span>Open</span>} />);
  expect(host.textContent).toContain("Open");
  expect(host.textContent).not.toContain("/mo");
});

it("a unit still follows its amount", () => {
  const host = show(<ProjectCard name="Feed" amount="$500" unit="/mo" />);
  expect(host.textContent).toContain("$500 /mo");
});
