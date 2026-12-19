// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Checkbox } from "../src/components/Checkbox.tsx";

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

it("keeps an invalid checkbox invalid over a stray aria-invalid", () => {
  const host = show(
    <>
      <Checkbox invalid aria-invalid={false} aria-label=" " />
      <Checkbox aria-invalid aria-label=" Agree " />
    </>,
  );
  const fields = [...host.querySelectorAll('[role="checkbox"]')];
  expect(fields[0]?.getAttribute("aria-invalid")).toBe("true");
  expect(fields[0]?.hasAttribute("aria-label")).toBe(false);
  expect(fields[1]?.getAttribute("aria-invalid")).toBe("true");
  expect(fields[1]?.getAttribute("aria-label")).toBe("Agree");
});
