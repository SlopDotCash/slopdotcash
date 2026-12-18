// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { Leaderboard } from "../src/components/Leaderboard.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previous = environment.IS_REACT_ACT_ENVIRONMENT;
let root: Root | undefined;

function show(node: ReactNode) {
  act(() => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

beforeAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.replaceChildren();
});

afterAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = previous;
});

it("reads a rank that is not a positive whole number as a dash and keeps a real rank", () => {
  const host = show(
    <Leaderboard
      label="Standings"
      rows={[
        { rank: Number.NaN, actor: { login: "unknown" }, points: "10" },
        { rank: 0, actor: { login: "zero" }, points: "9" },
        { rank: -2, actor: { login: "negative" }, points: "8" },
        { rank: 1.5, actor: { login: "fractional" }, points: "7" },
        { rank: Number.POSITIVE_INFINITY, actor: { login: "endless" }, points: "6" },
        { rank: 1, actor: { login: "first" }, points: "5" },
      ]}
    />,
  );
  const ranks = [...host.querySelectorAll("tbody tr")].map((row) => row.querySelector("td")?.textContent);
  expect(ranks).toEqual(["—", "—", "—", "—", "—", "1"]);
});
