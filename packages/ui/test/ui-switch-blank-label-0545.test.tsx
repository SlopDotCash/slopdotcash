// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Switch } from "../src/components/Switch.tsx";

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

it("leaves a blank switch label out and trims a padded one", () => {
  const host = show(
    <>
      <Switch aria-label=" " />
      <Switch aria-label=" Alerts " />
    </>,
  );
  const fields = [...host.querySelectorAll('[role="switch"]')];
  expect(fields[0]?.hasAttribute("aria-label")).toBe(false);
  expect(fields[1]?.getAttribute("aria-label")).toBe("Alerts");
});
