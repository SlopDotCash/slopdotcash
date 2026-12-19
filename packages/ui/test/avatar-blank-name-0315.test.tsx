// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Avatar } from "../src/components/Avatar.tsx";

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

it("says whose picture it is when the name is blank", () => {
  const host = show(<Avatar name=" " src=" " decorative={false} aria-label="Elsewhere" />);
  expect(host.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe("Person");
  expect(host.querySelector("img")).toBeNull();
  expect(host.textContent).toBe("P");
  const padded = show(<Avatar name=" Senku " decorative={false} />);
  expect(padded.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe("Senku");
  expect(padded.textContent).toBe("S");
});
