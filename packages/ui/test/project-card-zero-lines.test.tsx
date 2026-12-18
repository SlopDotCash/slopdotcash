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

it("shows zero lines, icon and tags instead of dropping them", () => {
  const host = show(<ProjectCard name="Umia" icon={0} lines={0} tags={0} />);
  expect(host.textContent).toContain("0 Umia");
  expect(host.textContent).toContain("00");
});

it("leaves false or empty lines and tags out", () => {
  const host = show(<ProjectCard name="Umia" lines={false} tags="" />);
  expect(host.textContent).not.toContain("0");
});
