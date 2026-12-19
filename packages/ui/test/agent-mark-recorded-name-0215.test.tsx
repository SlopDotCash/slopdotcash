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

it("shows the mark for a recorded agent name", () => {
  const known = show(<AgentMark agent={" claude  code " as never} showName />);
  expect(known.textContent).toBe("Claude Code");
  expect(known.querySelector("[aria-hidden]")?.getAttribute("style")).toContain("claude-code");
  const unknown = show(<AgentMark agent={" Some Bot " as never} showName />);
  expect(unknown.textContent).toBe("Some Bot");
  expect(unknown.querySelector("[aria-hidden]")?.getAttribute("style")).toBeNull();
  const blank = show(<AgentMark agent={" " as never} />);
  expect(blank.textContent).toBe("Agent");
});
