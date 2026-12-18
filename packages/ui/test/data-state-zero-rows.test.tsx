// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { DataState } from "../src/components/DataState.tsx";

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

it("shows a zero row of a current read instead of dropping it", () => {
  const host = show(<DataState status="Current">{0}</DataState>);
  expect(host.textContent).toBe("0");
});

it("shows a zero update time beside the stale notice", () => {
  const host = show(
    <DataState status="Stale" updatedAt={0}>
      rows
    </DataState>,
  );
  expect(host.textContent).toContain("· 0");
  expect(host.textContent).toContain("rows");
});
