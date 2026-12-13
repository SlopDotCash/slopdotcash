// @vitest-environment happy-dom
// spec/ui/controls.md, "An invalid field is described by its error, then its hint"
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { Field, Input } from "../src/index.ts";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previous = environment.IS_REACT_ACT_ENVIRONMENT;
let root: Root | undefined;

function show(node: ReactNode) {
  act(() => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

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

it("does not mark a field invalid for an error with nothing to read", () => {
  const blank = show(
    <Field label="Name" error="   " hint="  ">
      <Input />
    </Field>,
  );
  const blankInput = blank.querySelector("input")!;
  expect(blankInput.getAttribute("aria-invalid")).toBeNull();
  expect(blankInput.getAttribute("aria-describedby")).toBeNull();

  const named = show(
    <Field label="Name" error="Required" hint="As on the account">
      <Input />
    </Field>,
  );
  const namedInput = named.querySelector("input")!;
  expect(namedInput.getAttribute("aria-invalid")).toBe("true");
  expect(named.textContent).toContain("Required");
});
