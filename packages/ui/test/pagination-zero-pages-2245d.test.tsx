// @vitest-environment happy-dom
// spec/ui/pagination.md, "Story: Move through pages without leaving the list"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Pagination } from "../src/components/Pagination.tsx";

let host: HTMLDivElement | undefined;

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});

afterEach(() => {
  document.body.replaceChildren();
  host = undefined;
});

function show(pages: number) {
  host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(<Pagination state={{ page: 1, pages }} onSend={() => {}} />);
  });
  return host;
}

it("shows nothing when there are no pages or only one", () => {
  expect(show(0).querySelector("nav")).toBeNull();
  expect(show(1).querySelector("nav")).toBeNull();
});

it("still shows the navigation for two pages", () => {
  expect(show(2).querySelector("nav")).not.toBeNull();
});
