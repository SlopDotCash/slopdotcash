// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Textarea } from "../src/components/Textarea.tsx";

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

it("keeps an invalid textarea invalid over a stray aria-invalid", () => {
  const host = show(
    <>
      <Textarea invalid aria-invalid={false} aria-label=" " />
      <Textarea aria-invalid aria-label=" Notes " />
    </>,
  );
  const fields = [...host.querySelectorAll("textarea")];
  expect(fields[0]?.getAttribute("aria-invalid")).toBe("true");
  expect(fields[0]?.hasAttribute("aria-label")).toBe(false);
  expect(fields[1]?.getAttribute("aria-invalid")).toBe("true");
  expect(fields[1]?.getAttribute("aria-label")).toBe("Notes");
});
