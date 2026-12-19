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

it("does not mark or describe a field whose error and hint are blank", () => {
  const blank = show(
    <Field label="Name" error=" " hint=" ">
      <input />
    </Field>,
  );
  const input = blank.querySelector("input")!;
  expect(input.getAttribute("aria-invalid")).toBeNull();
  expect(input.getAttribute("aria-describedby")).toBeNull();
  expect(blank.textContent).toBe("Name");
  const real = show(
    <Field label="Name" error="Required" hint="Your full name">
      <input />
    </Field>,
  );
  const described = real.querySelector("input")!;
  expect(described.getAttribute("aria-invalid")).toBe("true");
  expect(described.getAttribute("aria-describedby")?.split(" ")).toHaveLength(2);
  expect(real.textContent).toContain("Required");
  expect(real.textContent).toContain("Your full name");
});
