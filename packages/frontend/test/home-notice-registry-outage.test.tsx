// @vitest-environment happy-dom
// spec/frontend/presentation.md, "A dated sponsored-pools notice shows under the header until 12 December 2026 unless dismissed"; spec/frontend/registry.md, "A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale"
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RegistryGate } from "../src/app/RegistryGate.tsx";
import { projectTermsOf } from "../src/reads/registryTerms.ts";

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

describe("registry project terms cycle data (run276)", () => {
  const bootWith = (reward: Record<string, unknown>) =>
    ({
      freshness: { tag: "RegistryFailed" },
      projects: [
        {
          id: "demo",
          repositories: [],
          reward: {
            kind: "monthly-pool",
            currency: "USDC",
            chain: "base",
            rewardStartAt: "2026-01-01T00:00:00.000Z",
            monthlyCapMinor: "1000",
            feeBasisPoints: 200,
            fundingState: "committed",
            ...reward,
          },
        },
      ],
      error: undefined,
    }) as Parameters<typeof projectTermsOf>[0];

  it("terms with a nonexistent share-history cycle are refused whole, not silently shortened", () => {
    expect(projectTermsOf(bootWith({ maintainerShareHistory: [{ throughCycle: "2026-13", basisPoints: 500 }] }))).toEqual([]);
  });

  it("terms naming one cycle cap twice, or a nonexistent cycle, are refused whole", () => {
    expect(
      projectTermsOf(
        bootWith({
          cycleCaps: [
            { cycleId: "2026-12", monthlyCapMinor: "500" },
            { cycleId: "2026-12", monthlyCapMinor: "600" },
          ],
        }),
      ),
    ).toEqual([]);
    expect(projectTermsOf(bootWith({ cycleCaps: [{ cycleId: "2026-13", monthlyCapMinor: "500" }] }))).toEqual([]);
  });

  it("well-formed cycle caps and share history still read through", () => {
    const terms = projectTermsOf(
      bootWith({
        cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: "500" }],
        maintainerShareHistory: [{ throughCycle: "2026-11", basisPoints: 500 }],
      }),
    );
    expect(terms).toHaveLength(1);
    expect(JSON.stringify(terms, (_key: string, value: unknown) => (typeof value === "bigint" ? value.toString() : value))).toContain("202611");
  });
});
