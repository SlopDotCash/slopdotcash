// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Leaderboard } from "../src/components/Leaderboard.tsx";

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

it("adds no Share column when every share is blank", () => {
  const host = show(<Leaderboard label="Standings" rows={[{ rank: 1, actor: { login: "octocat" }, points: "10", share: "  " }]} />);
  expect(host.querySelectorAll("th")).toHaveLength(3);
  expect(host.textContent).not.toContain("Share");
});
