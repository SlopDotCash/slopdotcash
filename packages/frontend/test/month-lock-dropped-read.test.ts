// spec/frontend/monthLock.md, "The card appears only once the finalized read shows pledge support"; spec/frontend/monthLock.md, "A failed transaction locks or releases nothing, an included lock waits for the finalized read before the card shows it, and an included release lowers the shown total at once"
import { webCrypto } from "@repo/platform/crypto";
import { escrowAbi, factoryAbi } from "@repo/settlement/chain/evm/abi";
import { fromAmount } from "@repo/settlement/kernels/amounts";
import { periodContaining } from "@repo/settlement/kernels/calendar";
import { Effect, Layer, ManagedRuntime, Stream } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { decodeFunctionData, encodeAbiParameters, encodeFunctionData, encodeFunctionResult, toFunctionSelector, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import type { FundingVault } from "../src/kernels/poolFunding.ts";
import { connectCard, lockDesk, lockMachine, readCard, releaseCard, reviewCard, sendCard, watchCard, type LockConnection } from "../src/screens/funding/vault/monthLock.vibe";
import { WalletChoice } from "../src/wallets/core/discovery.vibe";
import type { EvmVault, VaultReview } from "../src/wallets/owner/evmVault.vibe";

const owner = "0x00000000000000000000000000000000000000a1";
const factory = "0x00000000000000000000000000000000000000fa";
const factoryImplementation = "0x00000000000000000000000000000000000000f1";
const registrar = "0x00000000000000000000000000000000000000f2";
const feeRecipient = "0x00000000000000000000000000000000000000fe";
const ether = 10n ** 18n;
const nowSeconds = Math.floor(Date.now() / 1000);
const current = Number(periodContaining(nowSeconds));
const codeSha256 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array([0x60, 0x80]))), (byte) => byte.toString(16).padStart(2, "0")).join("");
const review: VaultReview = {
  codeSha256,
  implementation: undefined,
  factory: { address: factory, codeSha256, implementation: { address: factoryImplementation, codeSha256 }, registrar },
  feeRecipient,
  bindingDelaySeconds: 0n,
  purpose: "OrdinaryPurpose",
};
const vault: EvmVault = { network: "base-mainnet", chainId: 8453n, vault: "0x00000000000000000000000000000000000000aa", asset: "0x0000000000000000000000000000000000000000", owner, review };
const quantity = (value: bigint) => `0x${value.toString(16)}`;
const blockHash = `0x${"b".repeat(64)}`;
const txHash = `0x${"c".repeat(64)}`;

function selector(name: string): string {
  const item = escrowAbi.find((entry) => entry.type === "function" && entry.name === name);
  if (item === undefined || item.type !== "function") throw new Error(`no function ${name}`);
  return toFunctionSelector(item);
}

function fixture(pledges: Map<number, { amount: bigint; open: boolean }>) {
  let sent: { from: string; to: string; data: string; value: string } | undefined;
  const read = (to: string, data: string): string => {
    if (to.toLowerCase() === factory) {
      if (data === encodeFunctionData({ abi: factoryAbi, functionName: "registrar" }))
        return encodeFunctionResult({ abi: factoryAbi, functionName: "registrar", result: registrar });
      return encodeAbiParameters([{ type: "address" }], [vault.vault as Hex]);
    }
    const name = escrowAbi.find((item) => item.type === "function" && data.startsWith(selector(item.name)));
    if (name === undefined || name.type !== "function") throw new Error(`unexpected call ${data}`);
    if (name.name === "totals") return encodeFunctionResult({ abi: escrowAbi, functionName: "totals", result: [10n * ether, 0n, 0n, 0n, 0n, 10n * ether, 0n, 0n, 0n, 10n * ether] });
    if (name.name === "token") return encodeFunctionResult({ abi: escrowAbi, functionName: "token", result: vault.asset as Hex });
    if (name.name === "decimals") return encodeFunctionResult({ abi: escrowAbi, functionName: "decimals", result: 18 });
    if (name.name === "owner") return encodeFunctionResult({ abi: escrowAbi, functionName: "owner", result: owner as Hex });
    if (name.name === "feeRecipient") return encodeFunctionResult({ abi: escrowAbi, functionName: "feeRecipient", result: feeRecipient });
    if (name.name === "factory") return encodeFunctionResult({ abi: escrowAbi, functionName: "factory", result: factory });
    if (name.name === "bindingDelay") return encodeFunctionResult({ abi: escrowAbi, functionName: "bindingDelay", result: 0n });
    if (name.name === "purpose") return encodeFunctionResult({ abi: escrowAbi, functionName: "purpose", result: 0 });
    if (name.name === "projectId") return encodeFunctionResult({ abi: escrowAbi, functionName: "projectId", result: `0x${"5".repeat(64)}` as Hex });
    if (name.name === "currentPeriod") return encodeFunctionResult({ abi: escrowAbi, functionName: "currentPeriod", result: current });
    if (name.name === "openPledgedGross") return encodeFunctionResult({ abi: escrowAbi, functionName: "openPledgedGross", result: [...pledges.values()].reduce((sum, pledge) => (pledge.open ? sum + pledge.amount : sum), 0n) });
    if (name.name === "monthPledges") {
      const [period] = decodeFunctionData({ abi: escrowAbi, data: data as Hex }).args as unknown as [number];
      const found = pledges.get(period);
      return encodeFunctionResult({ abi: escrowAbi, functionName: "monthPledges", result: [found?.amount ?? 0n, found?.open ?? false] });
    }
    throw new Error(`unexpected getter ${name.name}`);
  };
  const provider = {
    request: ({ method, params = [] }: { method: string; params?: ReadonlyArray<unknown> }) => {
      const [first] = params as ReadonlyArray<Record<string, string>>;
      if (method === "eth_chainId") return Promise.resolve("0x2105");
      if (method === "eth_accounts" || method === "eth_requestAccounts") return Promise.resolve([owner]);
      if (method === "eth_call") {
        try {
          return Promise.resolve(read(String(first?.to), String(first?.data)));
        } catch (error) {
          return Promise.reject(error instanceof Error ? error : new Error(String(error)));
        }
      }
      if (method === "eth_getBalance") return Promise.resolve(quantity(10n * ether));
      if (method === "eth_estimateGas") return Promise.resolve("0x5208");
      if (method === "eth_sendTransaction") {
        const asked = first as unknown as { from: string; to: string; data: string; value?: string };
        sent = { from: asked.from, to: asked.to, data: asked.data, value: asked.value ?? "0x0" };
        const decoded = decodeFunctionData({ abi: escrowAbi, data: asked.data as Hex });
        const args = decoded.args as unknown as ReadonlyArray<number | bigint>;
        if (decoded.functionName === "expirePledge") pledges.set(Number(args[0]), { amount: pledges.get(Number(args[0]))?.amount ?? 0n, open: false });
        else for (let index = 0; index < Number(args[1]); index++) pledges.set(Number(args[0]) + index, { amount: BigInt(args[2] ?? 0n), open: true });
        return Promise.resolve(txHash);
      }
      if (method === "eth_getTransactionReceipt")
        return Promise.resolve({ status: "0x1", transactionHash: txHash, blockNumber: "0xa", blockHash, transactionIndex: "0x0", logs: [] });
      if (method === "eth_getTransactionByHash")
        return Promise.resolve(sent === undefined ? null : { hash: txHash, from: sent.from, to: sent.to, input: sent.data, value: sent.value, blockNumber: "0xa", blockHash, transactionIndex: "0x0" });
      if (method === "eth_getBlockByNumber") {
        const block = params[0] === "finalized" ? 100n : params[0] === "latest" ? 10n : BigInt(String(params[0]));
        return Promise.resolve({ number: quantity(block), hash: blockHash, timestamp: quantity(BigInt(nowSeconds)), transactions: block === 10n ? [txHash] : [] });
      }
      if (method === "eth_getCode") return Promise.resolve("0x6080");
      if (method === "eth_getStorageAt")
        return Promise.resolve(first?.to === factory || params[0] === factory ? encodeAbiParameters([{ type: "address" }], [factoryImplementation]) : `0x${"0".repeat(64)}`);
      return Promise.reject(new Error(`unsupported ${method}`));
    },
  };
  const choice = Layer.succeed(WalletChoice, {
    offers: Stream.empty,
    current: () => Effect.succeed([]),
    trusted: () => Effect.succeed(true),
    held: () => Effect.succeed({ kind: "legacyEvm" as const, provider, name: "test" }),
  });
  const runtime = ManagedRuntime.make(Layer.mergeAll(choice, webCrypto, FetchHttpClient.layer, lockDesk({ owner, evm: vault, solana: undefined })));
  const row = (free: bigint): FundingVault => ({
    network: vault.network,
    vault: vault.vault,
    freeBalance: free,
    openPledgedGross: [...pledges.values()].reduce((sum, pledge) => (pledge.open ? sum + pledge.amount : sum), 0n),
    pledges: [...pledges].map(([period, pledge]) => ({ period: period as never, amount: pledge.amount, open: pledge.open })),
  });
  const connection: LockConnection = { family: "evm", address: owner, evm: { id: 1, address: owner } };
  return { runtime, row, connection };
}

describe("month lock finalized read during checking", () => {
  it("a read that arrives while checking is applied once the lock is included", async () => {
    const { runtime, row, connection } = fixture(new Map());
    try {
      const result = await runtime.runPromise(
        Effect.gen(function* () {
          yield* readCard(row(10n * ether), 10n * ether, nowSeconds);
          yield* connectCard(connection);
          yield* reviewCard(connection, 3, "2", "", ether);
          const sentCard = yield* sendCard(connection);
          const during = yield* readCard(row(4n * ether), 4n * ether, nowSeconds);
          yield* watchCard(connection, Effect.void);
          const lock = yield* lockMachine();
          const after = yield* lock.get();
          return { sent: sentCard.rose ? sentCard.message : sentCard.value.phase, during: during.phase, phase: after.phase, shownLocked: fromAmount(after.shownLocked) };
        }),
      );
      expect(result.sent).toBe("LockChecking");
      expect(result.during).toBe("LockChecking");
      expect(result.phase).toBe("LockIdle");
      expect(result.shownLocked).toBe(6n * ether);
    } finally {
      await runtime.dispose();
    }
  }, 30_000);

  it("a pre-release snapshot arriving while checking does not restore the released total", async () => {
    const date = new Date(nowSeconds * 1000);
    date.setUTCMonth(date.getUTCMonth() - 3);
    const expired = date.getUTCFullYear() * 100 + date.getUTCMonth() + 1;
    const { runtime, row, connection } = fixture(new Map([[expired, { amount: 2n * ether, open: true }]]));
    try {
      const result = await runtime.runPromise(
        Effect.gen(function* () {
          yield* readCard(row(8n * ether), 8n * ether, nowSeconds);
          yield* connectCard(connection);
          const sentCard = yield* releaseCard(connection, expired, 2n * ether);
          const pendingSnapshot: FundingVault = {
            network: vault.network,
            vault: vault.vault,
            freeBalance: 9n * ether,
            openPledgedGross: 2n * ether,
            pledges: [{ period: expired as never, amount: 2n * ether, open: true }],
          };
          const during = yield* readCard(pendingSnapshot, 9n * ether, nowSeconds);
          yield* watchCard(connection, Effect.void);
          const lock = yield* lockMachine();
          const after = yield* lock.get();
          return { sent: sentCard.phase, during: during.phase, shownLocked: fromAmount(after.shownLocked) };
        }),
      );
      expect(result.sent).toBe("LockChecking");
      expect(result.during).toBe("LockChecking");
      expect(result.shownLocked).toBe(0n);
    } finally {
      await runtime.dispose();
    }
  }, 30_000);
});
