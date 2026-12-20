// @vitest-environment happy-dom
// spec/ui/pagination.md, "The page stays within the pages that exist"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Pagination } from "../src/components/Pagination.tsx";

beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  document.body.replaceChildren();
});

function show(pages: number) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(<Pagination state={{ page: 1, pages }} onSend={() => {}} label="Results" />);
  });
  return host;
}

it("shows no pagination for an empty or one-page list", () => {
  expect(show(0).querySelector("nav")).toBeNull();
  expect(show(1).querySelector("nav")).toBeNull();
  expect(show(2).querySelector("nav")).not.toBeNull();
});
