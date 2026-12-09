// @vitest-environment happy-dom
// spec/frontend/views.md, "Story: Read a contributor's profile"; spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates"
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { Projects } from "../src/screens/profiles/ProfilePage.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
environment.IS_REACT_ACT_ENVIRONMENT = true;

const actor = { id: "U_alice", login: "alice", avatarUrl: "https://avatars.githubusercontent.com/u/1" };

function manifest(id: string, name: string, slug: string, listingTier: string, status: string) {
  return { id, name, slug, listingTier, status, reward: { committedMinor: "0", monthlyCapMinor: "0" } };
}

const boot = {
  freshness: { tag: "Live" },
  error: undefined,
  projects: [
    manifest("zeta", "Alpha Name", "zeta-slug", "community", "active"),
    manifest("alpha", "Beta Name", "alpha", "community", "paused"),
    manifest("gone", "Gone Project", "gone-slug", "retired", "paused"),
  ],
} as never;

const view = (id: string) => ({ project: { id }, cycle: { id: "2026-12" }, leaders: [{ actor }] });
const standings = (ids: ReadonlyArray<string>) => ({ views: ids.map(view) }) as never;

describe("profile projects", () => {
  let root: Root | undefined;
  let container: HTMLDivElement | undefined;

  const render = async (ids: ReadonlyArray<string>) => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(() => Promise.resolve().then(() => root?.render(<Projects boot={boot} standings={standings(ids)} actor={actor as never} />)));
    return container;
  };
  const links = (el: HTMLElement) => [...el.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")]);

  afterEach(async () => {
    await act(() => Promise.resolve().then(() => root?.unmount()));
    container?.remove();
    root = undefined;
    container = undefined;
  });

  it("shows listed projects by name in name order (spec/frontend/views.md, \"Story: Read a contributor's profile\")", async () => {
    const el = await render(["alpha", "zeta"]);
    expect(el.textContent).toContain("December 2026");
    expect(links(el)).toEqual([
      ["Alpha Name", "/projects/zeta-slug"],
      ["Beta Name", "/projects/alpha"],
    ]);
  });

  it("keeps a retired project by its historical name, linked to the cycle archive (spec/frontend/projections.md, \"Project visibility, collection and installation have separate predicates\")", async () => {
    const el = await render(["gone", "zeta"]);
    expect(links(el)).toEqual([
      ["Alpha Name", "/projects/zeta-slug"],
      ["Gone Project", "/cycles?project=gone"],
    ]);
  });

  it("keeps a project with no record by its id, linked to the cycle archive (spec/frontend/projections.md, \"Project visibility, collection and installation have separate predicates\")", async () => {
    const el = await render(["legacy-x", "zeta"]);
    expect(links(el)).toEqual([
      ["Alpha Name", "/projects/zeta-slug"],
      ["legacy-x", "/cycles?project=legacy-x"],
    ]);
  });
});
