// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Leaderboard } from "../src/components/Leaderboard.tsx";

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

it("adds no share column for blank shares and keeps both rows of a repeated login", () => {
  const host = show(
    <Leaderboard
      label="Standings"
      rows={[
        { rank: 1, actor: { login: "senku" }, points: "10", share: "   " },
        { rank: 1, actor: { login: "senku" }, points: "10" },
      ]}
    />,
  );
  const headings = [...host.querySelectorAll("th")].map((head) => head.textContent);
  expect(headings).toEqual(["Rank", "Contributor", "Points"]);
  expect(host.querySelectorAll("tbody tr")).toHaveLength(2);
});
