// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Alert } from "../src/components/Alert.tsx";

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

it("keeps the announced role over a stray caller role", () => {
  const host = show(
    <>
      <Alert variant="warn" role="presentation" action=" "> </Alert>
      <Alert announcement="Silent" role="alert">Saved</Alert>
    </>,
  );
  expect(host.querySelector('[role="alert"]')?.textContent).toBe("Notice");
  expect(host.textContent).toContain("Saved");
  expect(host.querySelectorAll('[role="alert"]')).toHaveLength(1);
});
