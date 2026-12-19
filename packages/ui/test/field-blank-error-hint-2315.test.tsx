// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Field } from "../src/components/Field.tsx";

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

it("does not mark the control invalid for a blank error", () => {
  const host = show(
    <Field label="Name" error="   " hint="  ">
      <input />
    </Field>,
  );
  const control = host.querySelector("input");
  expect(control?.getAttribute("aria-invalid")).toBeNull();
  expect(control?.getAttribute("aria-describedby")).toBeNull();
  expect(host.querySelectorAll("p")).toHaveLength(0);
});
