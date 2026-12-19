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

it("reads a standing with no usable rank in order", () => {
  const host = show(
    <Leaderboard
      label="Standings"
      headings={{ rank: " ", actor: " Who ", points: "", share: " " }}
      rows={[
        { rank: 1.9, actor: { login: "ada" }, points: " 10 ", share: " " },
        { rank: Number.NaN, actor: { login: "ada" }, points: " ", share: "" },
      ]}
    />,
  );
  expect([...host.querySelectorAll("th")].map((head) => head.textContent)).toEqual(["Rank", "Who", "Points"]);
  const cells = [...host.querySelectorAll("tbody td")];
  expect(cells.map((cell) => cell.textContent)).toEqual(["1", "Aada", "10", "2", "Aada", "—"]);
  expect(cells[0]?.className).toContain("text-primary");
});
