// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { FileField } from "../src/components/FileField.tsx";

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

it("offers no remove action when the chosen file name is blank", () => {
  const host = show(<FileField aria-label="Project image" onFiles={() => {}} file="   " onRemove={() => {}} />);
  expect(host.querySelector('button[aria-label="Remove"]')).toBeNull();
  expect(host.querySelector('[role="status"]')?.textContent).toBe("");
});

it("still offers the remove action for a chosen file", () => {
  const host = show(<FileField aria-label="Project image" onFiles={() => {}} file="logo.png" onRemove={() => {}} />);
  expect(host.querySelector('button[aria-label="Remove"]')).not.toBeNull();
  expect(host.querySelector('[role="status"]')?.textContent).toBe("logo.png");
});
