// @vitest-environment happy-dom
// spec/ui/pagination.md, "The page stays within the pages that exist"
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePages } from "../src/screens/points/pages.ts";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
environment.IS_REACT_ACT_ENVIRONMENT = true;

describe("page moves at either end", () => {
  let root: Root | undefined;
  let container: HTMLDivElement | undefined;
  let move: ReturnType<typeof usePages>[1] | undefined;

  const render = async (requested: number, count: number, onPage: (page: number) => void) => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    const Probe = () => {
      const [, send] = usePages(requested, count, 24, onPage);
      move = send;
      return null;
    };
    await act(() => Promise.resolve().then(() => root?.render(<Probe />)));
  };

  afterEach(async () => {
    await act(() => Promise.resolve().then(() => root?.unmount()));
    container?.remove();
    root = undefined;
    container = undefined;
    move = undefined;
  });

  it("names no page past the last or before the first (spec/ui/pagination.md, \"The page stays within the pages that exist\")", async () => {
    const onPage = vi.fn();
    await render(2, 48, onPage);
    await act(() => Promise.resolve().then(() => move?.({ type: "forward" })));
    expect(onPage).not.toHaveBeenCalled();
  });

  it("still names the next page inside the list (spec/ui/pagination.md, \"The page stays within the pages that exist\")", async () => {
    const onPage = vi.fn();
    await render(1, 48, onPage);
    await act(() => Promise.resolve().then(() => move?.({ type: "back" })));
    expect(onPage).not.toHaveBeenCalled();
    await act(() => Promise.resolve().then(() => move?.({ type: "forward" })));
    expect(onPage).toHaveBeenCalledTimes(1);
    expect(onPage).toHaveBeenCalledWith(2);
  });
});
