// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { DataState } from "../src/components/DataState.tsx";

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

it("names the retry button when its word is blank", () => {
  const blank = show(
    <DataState status="Stale" retryLabel=" " onRetry={() => {}}>
      rows
    </DataState>,
  );
  const blankButton = blank.querySelector("button");
  expect(blankButton?.getAttribute("aria-label")).toBe("Retry");
  expect(blankButton?.getAttribute("title")).toBe("Retry");
  const padded = show(
    <DataState status="Stale" retryLabel=" Try again " onRetry={() => {}}>
      rows
    </DataState>,
  );
  expect(padded.querySelector("button")?.getAttribute("aria-label")).toBe("Try again");
});
