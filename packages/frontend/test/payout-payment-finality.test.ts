// @vitest-environment happy-dom
// spec/frontend/projections.md, "Payment states keep award, funding and settlement apart"; spec/frontend/projections.md, "Award, funding and settlement status are independent facts"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { Effect, Layer, ManagedRuntime } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { describe, expect, it } from "vitest";
import type { Route } from "../gen/app.ts";
import { pageServices } from "../src/app/runtime.vibe";
import { loadPayouts, payoutMessages } from "../src/flows/account/payouts.vibe";
import { paymentStatus } from "../src/screens/payouts/status.ts";
import { BrowserSession } from "../src/session/browserSession.vibe";

const accountRoute: Route = { kind: "Account", projectId: "", cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" };

const jsonResponse = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function account(transactionId: string | null) {
  return {
    githubUserId: "7",
    wallets: [],
    payments: [
      {
        id: "payment-1",
        vault: `0x${"4".repeat(40)}`,
        projectId: "charter",
        network: "base-mainnet",
        chain: "base",
        contributionMonth: "2026-11",
        assetAddress: `0x${"8".repeat(40)}`,
        assetDecimals: 6,
        grossBase: "1000000",
        feeBase: "10000",
        netBase: "990000",
        state: "paid",
        transactionId,
        submittedTransactionId: null,
        deliveryState: "paid",
      },
    ],
    monthlyAwards: [],
    balances: [],
    directTransfers: [],
    walletObservations: [],
  };
}

async function readPayouts(transactionId: string | null) {
  const fetcher: typeof globalThis.fetch = (input, init) => {
    const path = new URL(new Request(input, init).url, "https://slop.cash").pathname;
    if (path === "/api/v1/project-session") return Promise.resolve(jsonResponse(200, { session: { githubId: "7", githubLogin: "octo", admin: false } }));
    if (path === "/api/v1/payments/me") return Promise.resolve(jsonResponse(200, account(transactionId)));
    return Promise.resolve(jsonResponse(404, { error: "not_found" }));
  };
  const runtime = ManagedRuntime.make(Layer.provideMerge(pageServices(accountRoute), Layer.succeed(FetchHttpClient.Fetch, fetcher)));
  try {
    await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
    return await runtime.runPromise(loadPayouts(false));
  } finally {
    await runtime.dispose();
  }
}

describe("payouts read and paid payment evidence", () => {
  it("refuses a paid payment whose transaction id is only whitespace, like an empty one", async () => {
    expect(await readPayouts("   ")).toEqual({ kind: "failed", message: payoutMessages.invalid, accountChanged: false });
    expect(await readPayouts("")).toEqual({ kind: "failed", message: payoutMessages.invalid, accountChanged: false });
    expect(await readPayouts(null)).toEqual({ kind: "failed", message: payoutMessages.invalid, accountChanged: false });
  });

  it("accepts a paid payment with a real transaction id and presents it as paid", async () => {
    const transactionId = `0x${"a".repeat(64)}`;
    expect(await readPayouts(transactionId)).toMatchObject({ kind: "ready", account: { payments: [{ state: "paid", deliveryState: "paid", transactionId }] } });
    const paid = { state: "paid", deliveryState: "paid" } as const;
    expect(paymentStatus({ ...paid, transactionId }).label).not.toBe(paymentStatus({ ...paid, transactionId: null }).label);
  });
});
