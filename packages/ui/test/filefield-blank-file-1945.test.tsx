// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { FileField } from "../src/components/FileField.tsx";

beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => { document.body.replaceChildren(); });

function show(node: ReactNode) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => { root.render(node); });
  return host;
}

it("offers no remove action for a blank file name", () => {
  const host = show(<FileField aria-label="Avatar" onFiles={() => {}} file="   " onRemove={() => {}} />);
  expect(host.querySelector('button[aria-label="Remove"]')).toBeNull();
});
