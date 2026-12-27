// spec/frontend/batchedDeposit.md, "Included or missing-event evidence leaves verification pending"
import { withdrawCalldata } from "@repo/settlement/chain/evm/actions";
import { EVENT_TOPICS } from "@repo/settlement/chain/evm/events";
import { Effect, Layer, Stream } from "effect";
import { encodeAbiParameters, pad, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import { WalletChoice } from "../src/wallets/core/discovery.vibe";
import { type EvmVault, checkBatchDeposit, checkTransfer } from "../src/wallets/owner/evmVault.vibe";

const owner = "0x00000000000000000000000000000000000000a1";
const vaultAddress = "0x00000000000000000000000000000000000000ab";
const blockHash = `0x${"b".repeat(64)}`;
const hash = `0x${"c".repeat(64)}`;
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
const connection = { id: 1, address: owner };

function layer(logs: ReadonlyArray<unknown>, input: string) {
  const provider = {
    request: ({ method, params = [] }: { method: string; params?: ReadonlyArray<unknown> }) => {
      if (method === "eth_chainId") return Promise.resolve("0x2105");
      if (method === "eth_accounts") return Promise.resolve([owner]);
      if (method === "eth_getTransactionReceipt")
        return Promise.resolve({ status: "0x1", transactionHash: hash, blockNumber: "0xa", blockHash, transactionIndex: "0x0", logs });
      if (method === "eth_getTransactionByHash")
        return Promise.resolve({ hash, from: owner, to: vaultAddress, input, value: "0x0", blockNumber: "0xa", blockHash, transactionIndex: "0x0" });
      if (method === "eth_getBlockByNumber")
        return Promise.resolve(params[0] === "finalized" ? { number: "0x0", hash: `0x${"d".repeat(64)}` } : { number: "0xa", hash: blockHash });
      return Promise.reject(new Error(`unsupported ${method}`));
    },
  };
  return Layer.succeed(WalletChoice, {
    offers: Stream.empty,
    current: () => Effect.succeed([]),
    trusted: () => Effect.succeed(true),
    held: () => Effect.succeed({ kind: "legacyEvm" as const, provider, name: "test" }),
  });
}

function log(topic: string, topics: ReadonlyArray<string>, data: string) {
  return { address: vaultAddress, topics: [topic, ...topics], data, blockNumber: "0xa", blockHash, transactionHash: hash, logIndex: "0x0", removed: false };
}

describe("included transfer evidence", () => {
  it("an included deposit event for another amount leaves a batch deposit pending", async () => {
    const logs = [log(EVENT_TOPICS.Deposited, [pad(owner as Hex)], encodeAbiParameters([{ type: "uint128" }], [1_000_000n]))];
    const plan = { kind: "evmBatch" as const, from: owner, chainId: "0x2105", calls: [], reference: "", transaction: hash };
    const checked = await Effect.runPromise(
      Effect.gen(function* () {
        const other = yield* checkBatchDeposit(connection, vault, 2_000_000n, plan, hash);
        const exact = yield* checkBatchDeposit(connection, vault, 1_000_000n, plan, hash);
        return [other, exact];
      }).pipe(Effect.provide(layer(logs, "0x"))),
    );
    expect(checked).toEqual(["pending", "received"]);
  });

  it("an included withdrawal event with an unaccepted fee leaves the withdrawal pending", async () => {
    const gross = 10n ** 18n;
    const fee = gross / 10n;
    const logs = [
      log(
        EVENT_TOPICS.UnusedWithdrawn,
        [pad(owner as Hex)],
        encodeAbiParameters([{ type: "uint128" }, { type: "uint128" }, { type: "uint128" }], [gross, gross - fee, fee]),
      ),
    ];
    const plan = { kind: "evmCall" as const, from: owner, chainId: "0x2105", to: vaultAddress, data: withdrawCalldata(gross), value: "0x0" };
    const checked = await Effect.runPromise(
      checkTransfer(connection, vault, "withdraw", "send", gross, plan, hash).pipe(Effect.provide(layer(logs, withdrawCalldata(gross)))),
    );
    expect(checked).toBe("pending");
  });
});
