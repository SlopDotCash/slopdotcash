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

it("shows rows that are zero, and a stale read's zero update mark", () => {
  const current = show(<DataState status="Current">{0}</DataState>);
  expect(current.textContent).toBe("0");
  const stale = show(
    <DataState status="Stale" updatedAt={0}>
      rows
    </DataState>,
  );
  expect(stale.textContent).toContain("· 0");
  expect(stale.textContent).toContain("rows");
});
