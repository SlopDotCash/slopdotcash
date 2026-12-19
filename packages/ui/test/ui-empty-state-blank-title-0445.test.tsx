// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { EmptyState } from "../src/components/EmptyState.tsx";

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

it("names what is missing when the title is blank", () => {
  const host = show(
    <EmptyState title=" " icon=" ">
      {" "}
    </EmptyState>,
  );
  expect(host.textContent?.trim()).toBe("Nothing here yet");
  expect(host.querySelectorAll("div")).toHaveLength(1);
});
