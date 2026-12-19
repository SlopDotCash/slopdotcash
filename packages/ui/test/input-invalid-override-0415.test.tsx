// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Input } from "../src/components/Input.tsx";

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

it("keeps an invalid input invalid over a stray aria-invalid", () => {
  const host = show(
    <>
      <Input invalid aria-invalid={false} aria-label=" " />
      <Input aria-invalid aria-label=" Name " />
    </>,
  );
  const fields = [...host.querySelectorAll("input")];
  expect(fields[0]?.getAttribute("aria-invalid")).toBe("true");
  expect(fields[0]?.hasAttribute("aria-label")).toBe(false);
  expect(fields[1]?.getAttribute("aria-invalid")).toBe("true");
  expect(fields[1]?.getAttribute("aria-label")).toBe("Name");
});
