// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { CardTitle } from "../src/components/Card.tsx";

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

it("names a blank card title and trims a padded one", () => {
  const host = show(
    <>
      <CardTitle> </CardTitle>
      <CardTitle />
      <CardTitle> Alpha </CardTitle>
      <CardTitle>
        <span>Beta</span>
      </CardTitle>
    </>,
  );
  expect([...host.querySelectorAll("h3")].map((title) => title.textContent)).toEqual(["Untitled", "Untitled", "Alpha", "Beta"]);
});
