// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Disclosure } from "../src/components/Disclosure.tsx";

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

it("names a blank disclosure summary and trims a padded one", () => {
  const host = show(
    <>
      <Disclosure summary=" ">Hidden</Disclosure>
      <Disclosure summary=" History ">Shown</Disclosure>
    </>,
  );
  const triggers = [...host.querySelectorAll("button")];
  expect(triggers.map((trigger) => trigger.textContent?.trim())).toEqual(["Details", "History"]);
});
