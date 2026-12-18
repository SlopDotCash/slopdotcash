// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Pagination } from "../src/components/Pagination.tsx";

let root: Root | undefined;
function show(node: ReactNode) {
  act(() => root?.unmount());
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => root?.render(node));
  return host;
}
beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
});

it("blank pagination labels still name the landmark, its moves and the page status", () => {
  const host = show(
    <Pagination state={{ page: 2, pages: 5 }} onSend={() => {}} label=" " backLabel="" forwardLabel="  " pageLabel={() => " "} />,
  );
  expect(host.querySelector("nav")!.getAttribute("aria-label")).toBe("Pagination");
  const buttons = host.querySelectorAll("button");
  expect(buttons[0]!.getAttribute("aria-label")).toBe("Previous page");
  expect(buttons[1]!.getAttribute("aria-label")).toBe("Next page");
  expect(host.querySelector('[role="status"]')!.textContent).toContain("Page 2 of 5");
});
