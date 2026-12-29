// @vitest-environment happy-dom
// spec/frontend/referralSettings.md, "The claim surface renders only for an enabled program whose posting is activated"
import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { pageRuntime } from "../src/app/runtime.vibe";
import { ReferralClaims } from "../src/screens/payouts/ReferralClaims.tsx";
import { BrowserSession } from "../src/session/browserSession.vibe";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const reads: Array<(response: Response) => void> = [];
vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
  const { pathname } = new URL(new Request(input, init).url);
  if (pathname === "/api/v1/referrals/me") return new Promise<Response>((answer) => reads.push(answer));
  return Promise.resolve(Response.json({ error: "not_found" }, { status: 404 }));
});

const enabled = () =>
  Response.json({
    enabled: true,
    status: "ready",
    program: {
      network: "robinhood-mainnet",
      chainId: 4663,
      distributor: "0x0000000000000000000000000000000000000001",
      token: "0x0000000000000000000000000000000000000002",
      decimals: 18,
      codeHash: "a".repeat(64),
    },
    observedAt: null,
    finalizedAt: null,
    wallet: null,
    accruedBase: "1000000000000000000",
    claimedBase: "0",
    claimableBase: "1000000000000000000",
    pendingBase: "0",
    paused: false,
    ended: false,
    latestVoided: false,
    pendingUntil: null,
    claim: { period: "2026-12", epoch: 1, root: `0x${"b".repeat(64)}`, cumulativeBase: "1000000000000000000", proof: [] },
  });

it("keeps an enabled referral section when a refresh fails", async () => {
  const runtime = pageRuntime({ kind: "Earnings", projectId: "", cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" });
  await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const press = async (name: string) => {
    await act(() => Promise.resolve([...host.querySelectorAll("button")].find((button) => button.textContent?.trim() === name)?.click()));
  };
  await act(() => Promise.resolve(root.render(<ReferralClaims runtime={runtime} githubId="7" />)));
  await vi.waitFor(() => expect(reads).toHaveLength(1));
  await act(() => Promise.resolve(reads[0]?.(enabled())));
  await vi.waitFor(() => expect(host.textContent).toContain("Referral rewards"));
  await press("Refresh claim status");
  await vi.waitFor(() => expect(reads).toHaveLength(2));
  await act(() => Promise.resolve(reads[1]?.(Response.json({ error: "unavailable" }, { status: 503 }))));
  await vi.waitFor(() => expect(host.textContent).toContain("Referral rewards could not be refreshed."));
  expect(host.textContent).toContain("Accrued");
  expect([...host.querySelectorAll("button")].some((button) => button.textContent?.trim() === "Retry")).toBe(true);
  await act(() => Promise.resolve(root.unmount()));
  host.remove();
  await runtime.dispose();
});
