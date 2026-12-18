// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { EmptyState } from "../src/components/EmptyState.tsx";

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

it("shows a zero icon instead of dropping it", () => {
  const host = show(<EmptyState title="No projects yet" icon={0} />);
  expect(host.textContent).toBe("0No projects yet");
});

it("leaves a false or empty icon out", () => {
  const host = show(<EmptyState title="No projects yet" icon={false} />);
  expect(host.textContent).toBe("No projects yet");
  const empty = show(<EmptyState title="No projects yet" icon="" />);
  expect(empty.textContent).toBe("No projects yet");
});
