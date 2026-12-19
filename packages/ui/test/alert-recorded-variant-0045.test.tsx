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

it("wears its recorded kind and interrupts as that kind should", () => {
  const warn = show(<Alert variant={" WARN " as never}>Careful</Alert>);
  expect(warn.firstElementChild?.getAttribute("role")).toBe("alert");
  expect(warn.firstElementChild?.className).toContain("border-warn");
  const assertive = show(
    <Alert variant="info" announcement={"assertive" as never}>
      Now
    </Alert>,
  );
  expect(assertive.firstElementChild?.getAttribute("role")).toBe("alert");
  const silent = show(
    <Alert variant="destructive" announcement={" silent " as never}>
      Quiet
    </Alert>,
  );
  expect(silent.firstElementChild?.getAttribute("role")).toBeNull();
  const unknown = show(<Alert variant={"loud" as never}>Plain</Alert>);
  expect(unknown.firstElementChild?.getAttribute("role")).toBe("status");
  expect(unknown.firstElementChild?.className).toContain("border-border");
});
