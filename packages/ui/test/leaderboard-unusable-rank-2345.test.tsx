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

it("reads an unusable rank as the place and drops a blank share column", () => {
  const host = show(
    <Leaderboard
      label="Standings"
      headings={{ rank: " ", actor: "", points: "  ", share: " " }}
      rows={[
        { rank: Number.NaN, actor: { login: "ada" }, points: "10", share: " " },
        { rank: 2, actor: { login: "ada" }, points: "9" },
      ]}
    />,
  );
  expect([...host.querySelectorAll("th")].map((head) => head.textContent)).toEqual(["Rank", "Contributor", "Points"]);
  const rows = [...host.querySelectorAll("tbody tr")];
  expect(rows).toHaveLength(2);
  expect(rows[0]?.querySelector("td")?.textContent).toBe("1");
  expect(host.textContent).not.toContain("NaN");
});
