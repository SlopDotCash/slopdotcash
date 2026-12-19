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

it("says the view is empty when the title is blank", () => {
  const host = show(<EmptyState title=" ">{" "}</EmptyState>);
  expect(host.querySelector("p")?.textContent).toBe("Nothing here yet");
  expect(host.textContent).toBe("Nothing here yet");
  const padded = show(
    <EmptyState title=" No projects ">
      <button type="button">Create</button>
    </EmptyState>,
  );
  expect(padded.querySelector("p")?.textContent).toBe("No projects");
  expect(padded.querySelector("button")?.textContent).toBe("Create");
});
