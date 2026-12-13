// @vitest-environment happy-dom
// spec/ui/index.md, "Each control kind has one primitive, and every component has stories"
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { Checkbox } from "../src/index.ts";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previous = environment.IS_REACT_ACT_ENVIRONMENT;
let root: Root | undefined;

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

it("shows a dash, not a check, while the checkbox is indeterminate", () => {
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => {
    root?.render(<Checkbox aria-label="Select all" checked="indeterminate" />);
  });
  const box = host.querySelector('[role="checkbox"]')!;
  expect(box.getAttribute("aria-checked")).toBe("mixed");
  expect(box.getAttribute("data-state")).toBe("indeterminate");
  const check = box.querySelector(".lucide-check")!;
  const minus = box.querySelector(".lucide-minus")!;
  expect(check.getAttribute("class")).toContain("group-data-[state=indeterminate]:hidden");
  expect(minus.getAttribute("class")).toContain("group-data-[state=indeterminate]:block");
  expect(box.getAttribute("class")).toContain("data-[state=indeterminate]:bg-primary");
});
