// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { Leaderboard } from "../src/components/Leaderboard.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
environment.IS_REACT_ACT_ENVIRONMENT = true;

describe("leaderboard share column", () => {
  let root: Root | undefined;
  let container: HTMLDivElement | undefined;

  const render = async (shares: ReadonlyArray<string | undefined>) => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    const rows = shares.map((share, index) => ({ rank: index + 1, actor: { login: `actor-${index}` }, points: "10", share }));
    await act(() => Promise.resolve().then(() => root?.render(<Leaderboard rows={rows} />)));
    return container;
  };

  afterEach(async () => {
    await act(() => Promise.resolve().then(() => root?.unmount()));
    container?.remove();
    root = undefined;
    container = undefined;
  });

  it("shows no share column when every share is blank", async () => {
    const el = await render(["", "   ", undefined]);
    expect(el.textContent).not.toContain("Share");
  });

  it("shows the share column when a row has a real share", async () => {
    const el = await render(["", "25%"]);
    expect(el.textContent).toContain("Share");
    expect(el.textContent).toContain("25%");
  });
});
