// spec/frontend/monthLock.md, "A failed transaction locks or releases nothing, an included lock waits for the finalized read before the card shows it, and an included release lowers the shown total at once"
import { Effect, Layer, Stream } from "effect";
import { describe, expect, it } from "vitest";
import { WalletChoice } from "../src/wallets/core/discovery.vibe";
import { sendLock } from "../src/wallets/owner/evmMonthLock.vibe";
import type { EvmVault } from "../src/wallets/owner/evmVault.vibe";

const owner = "0x00000000000000000000000000000000000000a1";
const vaultAddress = "0x00000000000000000000000000000000000000ab";
const review = {
  codeSha256: "0".repeat(64),
  implementation: undefined,
  factory: {
    address: "0x00000000000000000000000000000000000000fa",
    codeSha256: "0".repeat(64),
    implementation: { address: "0x00000000000000000000000000000000000000f1", codeSha256: "0".repeat(64) },
    registrar: "0x00000000000000000000000000000000000000f2",
  },
  feeRecipient: "0x00000000000000000000000000000000000000fe",
  bindingDelaySeconds: 0n,
  purpose: "OrdinaryPurpose" as const,
};
const vault: EvmVault = { network: "base-mainnet", chainId: 8453n, vault: vaultAddress, asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", owner, review };

describe("month lock deposit batch head", () => {
  it("a deposit-and-lock batch is not sent when the pre-prompt head cannot be read", async () => {
    const prompts: string[] = [];
    const provider = {
      request: ({ method, params = [] }: { method: string; params?: ReadonlyArray<unknown> }) => {
        if (method === "wallet_sendCalls" || method === "eth_sendTransaction") prompts.push(method);
        if (method === "eth_chainId") return Promise.resolve("0x2105");
        if (method === "eth_accounts") return Promise.resolve([owner]);
        if (method === "eth_getBlockByNumber" && params[0] === "finalized") return Promise.reject(new Error("finalized tag unsupported"));
        if (method === "eth_getBlockByNumber") return Promise.resolve({ number: "0xa", hash: `0x${"b".repeat(64)}` });
        return Promise.reject(new Error(`unsupported ${method}`));
      },
    };
    const layer = Layer.succeed(WalletChoice, {
      offers: Stream.empty,
      current: () => Effect.succeed([]),
      trusted: () => Effect.succeed(true),
      held: () => Effect.succeed({ kind: "legacyEvm" as const, provider, name: "test" }),
    });
    const facts = { periods: [202612], amountMinor: 1_000_000n, decimals: 6, depositText: "1", depositGross: 1_000_000n, batches: true, existing: [] };
    const outcome = await Effect.runPromise(
      sendLock({ id: 1, address: owner }, vault, facts, Effect.void).pipe(
        Effect.map(() => "sent"),
        Effect.catch((error: { readonly message?: string }) => Effect.succeed(error.message ?? String(error))),
        Effect.provide(layer),
      ),
    );
    expect(outcome).toBe("The wallet could not read the chain head before the lock. Review the lock again.");
    expect(prompts).toEqual([]);
  });
});
