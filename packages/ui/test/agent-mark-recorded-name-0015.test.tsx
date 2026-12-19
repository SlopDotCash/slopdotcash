// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { AgentMark } from "../src/components/AgentMark.tsx";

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

it("wears the recorded agent's own mark, and no mark for an unknown agent", () => {
  const codex = show(<AgentMark agent={" codex " as never} />);
  expect(codex.textContent).toBe("Codex");
  expect(codex.querySelector("span[aria-hidden]")).not.toBeNull();
  const unknown = show(<AgentMark agent={"Aider" as never} />);
  expect(unknown.querySelector("span[aria-hidden]")).toBeNull();
  expect(unknown.textContent).toBe("Aider");
  expect(unknown.querySelector("span span")?.className).not.toContain("sr-only");
  const blank = show(<AgentMark agent={" " as never} />);
  expect(blank.textContent).toBe("Agent");
});
