// spec/frontend/feePages.md, "A deposit is received at canonical inclusion and finished only at finality, and a deposit from the tab blocks another for an hour"
import { webCrypto } from "@repo/platform/crypto";
import { Effect, Layer, ManagedRuntime } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { describe, expect, it } from "vitest";
import { feeDesk, standingSetup, type PayAddress } from "../src/screens/fee/payFlow.vibe";
import { walletChoiceServices } from "../src/wallets/core/discovery.vibe";
import { depositedKey, publishedSolanaWay, publishedTerms } from "../src/wallets/fee/feeCalls.ts";

const item = `0x${"a".repeat(64)}`;
const address: PayAddress = { kind: "standingDeposit", githubId: "123", item };

function storageWithDeposit(at: number) {
  const values = new Map<string, string>([[depositedKey(item), JSON.stringify({ hash: `0x${"b".repeat(64)}`, network: "base-mainnet", at })]]);
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

async function confirmAfterDeposit(at: number) {
  const way = publishedSolanaWay(publishedTerms, "2000000");
  if (way === null) throw new Error("published Solana way");
  const fetch404: typeof globalThis.fetch = () => Promise.resolve(new Response(null, { status: 404 }));
  const runtime = ManagedRuntime.make(Layer.mergeAll(standingSetup, walletChoiceServices, webCrypto, FetchHttpClient.layer, Layer.succeed(FetchHttpClient.Fetch, fetch404)));
  try {
    return await runtime.runPromise(Effect.flatMap(feeDesk(address, storageWithDeposit(at)), (pay) => pay.confirmSolanaDue(way)));
  } finally {
    await runtime.dispose();
  }
}

describe("a Solana deposit confirmation after this tab already deposited", () => {
  it("is refused within the hour, before any fresh read can offer a second deposit (spec/frontend/feePages.md, \"A deposit is received at canonical inclusion and finished only at finality, and a deposit from the tab blocks another for an hour\")", async () => {
    await expect(confirmAfterDeposit(Date.now())).rejects.toThrow("A deposit from this browser tab is already on chain for this standing deposit. Nothing was sent.");
  });

  it("is no longer refused for the hour once the tab deposit is older than an hour (spec/frontend/feePages.md, \"A deposit is received at canonical inclusion and finished only at finality, and a deposit from the tab blocks another for an hour\")", async () => {
    await expect(confirmAfterDeposit(Date.now() - 2 * 60 * 60 * 1000)).rejects.toThrow("The standing deposit is unavailable.");
  });
});
