// spec/frontend/batchedDeposit.md, "Wallet references identify later lookups and uncertainty preserves the intent"; spec/frontend/batchedDeposit.md, "Included or missing-event evidence leaves verification pending"
import { EVENT_TOPICS } from "@repo/settlement/chain/evm/events";
import { Effect, Layer, Stream } from "effect";
import { encodeAbiParameters, pad, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import { WalletChoice } from "../src/wallets/core/discovery.vibe";
import type { SlotStorage } from "../src/wallets/core/slots.ts";
import { batchFlow } from "../src/wallets/owner/batchedDeposit.vibe";
import type { EvmVault } from "../src/wallets/owner/evmVault.vibe";
import { textOfSlot } from "../src/wallets/owner/flowSlots.ts";
import { planText, type EvmBatchPlan } from "../src/wallets/owner/ownerPlans.schema.ts";

const owner = "0x00000000000000000000000000000000000000a1";
const vaultAddress = "0x00000000000000000000000000000000000000ab";
const wrongHash = `0x${"d".repeat(64)}`;
const rightHash = `0x${"e".repeat(64)}`;
const blockHash = `0x${"b".repeat(64)}`;
const actor = 4242;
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

describe("batch deposit wrong hash recovery", () => {
  it("a finalized hash with no matching deposit event can be corrected for the same intent", async () => {
    const plan: EvmBatchPlan = {
      kind: "evmBatch",
      from: owner,
      chainId: "0x2105",
      calls: [{ to: vaultAddress, data: "0x", value: "0x0" }],
      reference: "",
      transaction: wrongHash,
    };
    const text = planText(plan);
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const entries = new Map<string, string>();
    const storage: SlotStorage = {
      getItem: (key) => entries.get(key) ?? null,
      setItem: (key, value) => void entries.set(key, value),
      removeItem: (key) => void entries.delete(key),
    };
    const slot = textOfSlot({ account: actor, plan: text, attempt: { identity: digest, bytesId: digest, hash: "", candidate: "" } });
    if (slot === null) throw new Error("slot text missing");
    storage.setItem("batch", slot);
    const provider = {
      request: ({ method, params = [] }: { method: string; params?: ReadonlyArray<unknown> }) => {
        if (method === "eth_chainId") return Promise.resolve("0x2105");
        if (method === "eth_accounts") return Promise.resolve([owner]);
        if (method === "eth_getTransactionReceipt") {
          const hash = String(params[0]);
          const logs = hash === rightHash
            ? [{ address: vaultAddress, topics: [EVENT_TOPICS.Deposited, pad(owner as Hex)], data: encodeAbiParameters([{ type: "uint128" }], [2_000_000n]), blockNumber: "0xa", blockHash, transactionHash: hash, logIndex: "0x0", removed: false }]
            : [];
          return Promise.resolve({ status: "0x1", transactionHash: hash, blockNumber: "0xa", blockHash, transactionIndex: "0x0", logs });
        }
        if (method === "eth_getBlockByNumber") {
          const block = params[0] === "finalized" ? 100n : params[0] === "latest" ? 10n : BigInt(String(params[0]));
          return Promise.resolve({ number: `0x${block.toString(16)}`, hash: blockHash, transactions: [wrongHash, rightHash] });
        }
        if (method === "eth_getCode") return Promise.resolve("0x6080");
        return Promise.reject(new Error(`unsupported ${method}`));
      },
    };
    const layer = Layer.succeed(WalletChoice, {
      offers: Stream.empty,
      current: () => Effect.succeed([]),
      trusted: () => Effect.succeed(true),
      held: () => Effect.succeed({ kind: "legacyEvm" as const, provider, name: "test" }),
    });
    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const flow = yield* batchFlow(storage, "batch");
        const connection = { id: 1, address: owner };
        const first = yield* Effect.match(flow.observe(connection, vault, 2_000_000n), {
          onFailure: (error) => error.message,
          onSuccess: (state) => state.phase,
        });
        const stuck = yield* flow.machine.get();
        const corrected = yield* flow.recoverHash(rightHash, actor);
        const verified = yield* flow.observe(connection, vault, 2_000_000n);
        return { first, stuck: [stuck.phase, stuck.evidence, stuck.transaction], corrected: [corrected.phase, corrected.evidence, corrected.transaction], verified: verified.phase, cleared: storage.getItem("batch") };
      }).pipe(Effect.provide(layer)),
    );
    expect(result.first).toContain("does not match this deposit");
    expect(result.stuck).toEqual(["HashKnown", "ChainFinalMissingEvent", wrongHash]);
    expect(result.corrected).toEqual(["HashKnown", "ChainPending", rightHash]);
    expect(result.verified).toBe("Verified");
    expect(result.cleared).toBeNull();
  });
});
