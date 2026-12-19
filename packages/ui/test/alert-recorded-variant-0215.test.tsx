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

it("interrupts and shows the edge for a recorded variant", () => {
  const warn = show(<Alert variant={" WARN " as never}>Careful</Alert>);
  const warnBox = warn.firstElementChild;
  expect(warnBox?.getAttribute("role")).toBe("alert");
  expect(warnBox?.className).toContain("border-warn");
  const silent = show(
    <Alert variant="destructive" announcement={" silent " as never}>
      Handled elsewhere
    </Alert>,
  );
  expect(silent.firstElementChild?.getAttribute("role")).toBeNull();
  expect(silent.firstElementChild?.className).toContain("border-destructive");
  const unknown = show(
    <Alert variant={"neon" as never} announcement={"loud" as never}>
      Done
    </Alert>,
  );
  expect(unknown.firstElementChild?.getAttribute("role")).toBe("status");
  expect(unknown.firstElementChild?.className).toContain("border-border");
});
