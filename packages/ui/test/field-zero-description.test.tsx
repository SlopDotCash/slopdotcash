// @vitest-environment happy-dom
// spec/ui/controls.md, "An invalid field is described by its error, then its hint"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Field, Input } from "../src/index.ts";

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});

afterEach(() => {
  document.body.replaceChildren();
});

it("shows an error and hint of zero instead of dropping both", () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(
      <Field label="Count" error={0} hint={0}>
        <Input />
      </Field>,
    );
  });
  const input = host.querySelector("input")!;
  expect(input.getAttribute("aria-invalid")).toBe("true");
  const describedBy = (input.getAttribute("aria-describedby") ?? "").split(" ");
  expect(describedBy).toHaveLength(2);
  for (const id of describedBy) {
    expect(document.getElementById(id)?.textContent).toBe("0");
  }
  act(() => root.unmount());
});
