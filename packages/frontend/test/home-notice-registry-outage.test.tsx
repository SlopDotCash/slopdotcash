// @vitest-environment happy-dom
// spec/frontend/presentation.md, "A dated sponsored-pools notice shows under the header until 12 December 2026 unless dismissed"; spec/frontend/registry.md, "A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale"
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RegistryGate } from "../src/app/RegistryGate.tsx";
import { animatedHeading, campaignTick, firstFrameOf } from "../src/screens/home/campaign.ts";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
environment.IS_REACT_ACT_ENVIRONMENT = true;

const frame = (children?: React.ReactNode) => children;

describe("Home during a registry outage", () => {
  let root: Root | undefined;
  let container: HTMLDivElement | undefined;

  const renderBlockedHome = async (now: string) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(now));
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(() =>
      Promise.resolve(
        root?.render(
          <RegistryGate kind="Home" freshness={{ tag: "RegistryFailed" }} frame={frame} onRetry={() => undefined}>
            <p>Home sections</p>
          </RegistryGate>,
        ),
      ),
    );
    return container;
  };

  afterEach(async () => {
    await act(() => Promise.resolve(root?.unmount()));
    container?.remove();
    localStorage.clear();
    vi.useRealTimers();
  });

  it("keeps the dated sponsored-pools notice above the unavailable section", async () => {
    const shown = await renderBlockedHome("2026-12-07T00:00:00.000Z");
    expect(shown.textContent).toContain("Projects are unavailable");
    expect(shown.textContent).toContain("Entries close 11 December");
    expect(shown.querySelector('a[href="/sponsored-pools"]')).not.toBeNull();
  });

  it("drops the notice once its date has passed", async () => {
    const shown = await renderBlockedHome("2026-12-12T00:00:00.000Z");
    expect(shown.textContent).toContain("Projects are unavailable");
    expect(shown.textContent).not.toContain("Entries close 11 December");
  });

  it("keeps a dismissed notice hidden during the outage", async () => {
    localStorage.setItem("slop:notice:sponsored-pools-2026", "dismissed");
    const shown = await renderBlockedHome("2026-12-07T00:00:00.000Z");
    expect(shown.textContent).toContain("Projects are unavailable");
    expect(shown.textContent).not.toContain("Entries close 11 December");
  });
});

describe("campaign heading animation (spec/frontend/presentation.md, \"The campaign keeps one stable accessible heading and respects reduced motion\") (run274)", () => {
  it("types whole graphemes, never half of one", () => {
    const campaign = { lead: "We", actions: ["ship \u{1F680} now"] } as unknown as Parameters<typeof animatedHeading>[0];
    const first = firstFrameOf(campaign);
    expect(first.characters).toBe(10);
    expect(animatedHeading(campaign, { action: 0, characters: 6, phase: "typing" })).toBe("We ship \u{1F680}");
    const tick = campaignTick(campaign, { action: 0, characters: 9, phase: "typing" });
    expect(tick.next.characters).toBe(10);
    expect(campaignTick(campaign, { action: 0, characters: 10, phase: "typing" }).next.phase).toBe("holding");
  });
});
