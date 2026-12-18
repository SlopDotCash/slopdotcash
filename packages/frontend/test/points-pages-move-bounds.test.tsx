// @vitest-environment happy-dom
// spec/ui/pagination.md, "The page stays within the pages that exist"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { usePages } from "../src/screens/points/pages.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("reports no page to read for a move past either end", () => {
  const reported: number[] = [];
  let move: ReturnType<typeof usePages>[1] | undefined;
  function Probe() {
    const [pages, send] = usePages(1, 30, 10, (page) => reported.push(page));
    move = send;
    return `${pages.page}/${pages.pages}`;
  }
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(<Probe />);
  });
  act(() => move?.({ type: "back" }));
  expect(reported).toEqual([]);
  act(() => move?.({ type: "forward" }));
  act(() => move?.({ type: "forward" }));
  act(() => move?.({ type: "forward" }));
  expect(reported).toEqual([2, 3]);
  act(() => {
    root.unmount();
  });
  host.remove();
});
