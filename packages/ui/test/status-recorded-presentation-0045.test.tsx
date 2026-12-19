// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Status, StatusIcon } from "../src/components/Status.tsx";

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

it("shows its word in its recorded tone, and survives an unknown presentation", () => {
  const recorded = show(<Status presentation={{ tone: " positive ", icon: "check", label: " " } as never} />);
  expect(recorded.textContent).toBe("Status");
  expect(recorded.firstElementChild?.className).toContain("text-ok");
  expect(recorded.querySelector("svg")).not.toBeNull();
  const unknown = show(<Status presentation={{ tone: "loud", icon: "star", label: " Open " } as never} />);
  expect(unknown.textContent).toBe("Open");
  expect(unknown.firstElementChild?.className).toContain("text-muted-foreground");
  expect(unknown.querySelector("svg")).not.toBeNull();
  const glyph = show(<StatusIcon icon={"star" as never} aria-label=" " />);
  expect(glyph.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  expect(glyph.querySelector("svg")?.getAttribute("aria-label")).toBeNull();
});
