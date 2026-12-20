// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { AgentMark } from "../src/components/AgentMark.tsx";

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

it("shows the name of an agent it does not know, with no broken mark", () => {
  const host = show(<AgentMark agent={"New Agent" as never} />);
  expect(host.querySelector("[aria-hidden]")).toBeNull();
  expect(host.textContent).toBe("New Agent");
  expect(host.querySelector(".sr-only")).toBeNull();
  const known = show(<AgentMark agent="Codex" />);
  expect(known.querySelector("[aria-hidden]")).not.toBeNull();
  expect(known.querySelector(".sr-only")?.textContent).toBe("Codex");
});
