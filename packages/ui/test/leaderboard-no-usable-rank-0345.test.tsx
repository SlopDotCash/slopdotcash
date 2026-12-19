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

it("stands rows in order when a rank is not usable", () => {
  const host = show(
    <Leaderboard
      label=" "
      headings={{ rank: " ", actor: " ", points: " ", share: " " }}
      rows={[
        { rank: Number.NaN, actor: { login: " " }, points: " ", share: " " },
        { rank: 0, actor: { login: " " }, points: " 10 " },
        { rank: 2.9, actor: { login: " senku " }, points: "9" },
      ]}
    />,
  );
  expect(host.querySelector('[role="region"]')?.getAttribute("aria-label")).toBe("Leaderboard");
  expect([...host.querySelectorAll("th")].map((head) => head.textContent)).toEqual(["Rank", "Contributor", "Points"]);
  const rows = [...host.querySelectorAll("tbody tr")];
  expect(rows.map((row) => row.querySelector("td")?.textContent)).toEqual(["1", "2", "2"]);
  expect(rows[0]?.textContent).toContain("Contributor");
  expect(rows[0]?.textContent).toContain("—");
  expect(rows[2]?.textContent).toContain("senku");
  const shared = show(<Leaderboard label="Standings" rows={[{ rank: 1, actor: { login: "senku" }, points: "10", share: " 10% " }]} />);
  expect([...shared.querySelectorAll("th")].map((head) => head.textContent)).toEqual(["Rank", "Contributor", "Points", "Share"]);
  expect(shared.querySelector("tbody tr")?.textContent).toContain("10%");
});
