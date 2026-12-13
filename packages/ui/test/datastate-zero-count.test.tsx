// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { DataState } from "../src/components/DataState.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
environment.IS_REACT_ACT_ENVIRONMENT = true;

describe("DataState", () => {
  let root: Root | undefined;
  let container: HTMLDivElement | undefined;
  const render = (node: ReactNode) => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => {
      root?.render(node);
    });
    return container;
  };
  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container?.remove();
    root = undefined;
    container = undefined;
  });

  it('shows a row count of zero and a stale count of zero (spec/ui/status.md, "Read states show loading, emptiness, staleness and failure differently")', () => {
    expect(render(<DataState status="Current">{0}</DataState>).textContent).toContain("0");
    expect(render(<DataState status="Stale" updatedAt={0}>rows</DataState>).textContent).toContain("· 0");
  });
});
