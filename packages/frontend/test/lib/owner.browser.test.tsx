import { base58Encode, base64Decode, base64Encode } from "@repo/platform/chain/solana";
import { webCrypto } from "@repo/platform/crypto";
import { PLEDGED_FUNDS_SELECTOR, escrowAbi, evmAddress, factoryAbi } from "@repo/settlement/chain/evm/abi";
import { depositCalldata, expirePledgeCalldata, pledgeMonthsCalldata, setMonthlyCommitmentCalldata } from "@repo/settlement/chain/evm/actions";
import { EVENT_TOPICS } from "@repo/settlement/chain/evm/events";
import { vaultKey } from "@repo/settlement/chain/evm/factories";
import { pledgeMonthInstructions } from "@repo/settlement/chain/solana/instructions";
import { compileLegacy } from "@repo/settlement/chain/solana/transactions";
import { fromAmount, toAmount } from "@repo/settlement/kernels/amounts";
import { type Period, isPeriod, periodContaining } from "@repo/settlement/kernels/calendar";
import { ordinaryFeeBase } from "@repo/settlement/kernels/fees";
import type { MonthlyOwnerView } from "@repo/settlement/client";
import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import { Effect, Exit, Fiber, Layer, ManagedRuntime, Option, Ref, Stream } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { TestClock } from "effect/testing";
import { act, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { type Hex, decodeFunctionData, encodeAbiParameters, encodeFunctionData, encodeFunctionResult, erc20Abi, pad, toFunctionSelector, verifyMessage } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { editorOpen } from "../../gen/frontend__ownerMonthly.ts";
import type { Route } from "../../gen/app.ts";
import { actor as actorOf, visitor } from "../../gen/frontend__ownerVault.ts";
import { type PoolFacts, fundersView, lessThanOneMonthText, noFundersText, noRefundDisclosure, publicFunding } from "../../gen/frontend__projections.ts";
import { Machine as MonthlyMachine } from "../../gen/frontend__ownerMonthly.effect.vibe";
import { Machine as ReadMachine } from "../../gen/frontend__requests.effect.vibe";
import { lockedFundsText } from "../../gen/frontend__vaultLocks.ts";
import { type FundingVault, unreadLocks } from "../../src/kernels/poolFunding.ts";
import { commitmentKey, monthBounds } from "../../src/screens/funding/awards/month.ts";
import { OwnerAwards } from "../../src/screens/funding/awards/OwnerAwards.tsx";
import { OwnerCommitment } from "../../src/screens/funding/awards/OwnerCommitment.tsx";
import { type PageRuntime, pageRuntime } from "../../src/app/runtime.vibe";
import { EscrowFunding, publicCoverage } from "../../src/screens/funding/vault/EscrowFunding.tsx";
import { lockProject, usdcSnapshot } from "../../src/screens/funding/vault/fixtures.ts";
import { VaultDesk, checkSetting, confirmTransferUnsent, connectWallet, followVault, fundersServicesOf, fundingMessages, reviewAction, savedAction, sendAction, savedFundingOf, savedRequestHeld, showFunders, vaultServices, vaultRuntime } from "../../src/screens/funding/vault/funding.vibe";
import type { FundingDeployment, FundingProject } from "../../src/screens/funding/vault/project.schema.ts";
import { vaultKeys as fundingKeys } from "../../src/screens/funding/vault/savedPlans.ts";
import { type LockConnection, connectCard, lockDesk, lockMachine, readCard, releaseCard, reviewCard, sendCard, sendsDeposit, watchCard } from "../../src/screens/funding/vault/monthLock.vibe";
import { VaultActions, type VaultActionsProps, useFollowed } from "../../src/screens/funding/vault/VaultActions.tsx";
import { WalletChoice, walletChoiceServices } from "../../src/wallets/core/discovery.vibe";
import { connectEvm } from "../../src/wallets/core/evm.vibe";
import { connectSolana } from "../../src/wallets/core/solana.vibe";
import { sessionSlots } from "../../src/wallets/core/slots.ts";
import { batchFlow } from "../../src/wallets/owner/batchedDeposit.vibe";
import { batchAwardMessages, reviewEvmAwardBatch, sendEvmAwardBatch } from "../../src/wallets/owner/awardReservationBatch.vibe";
import { deploymentOf, vaultMonthlyCap } from "../../src/wallets/owner/commitmentCalls.ts";
import type { OwnerPlan } from "../../src/wallets/owner/ownerPlans.schema.ts";
import { type EvmVault, type VaultReview, checkTransfer, evmVaultMessages, guardedSend, reviewTransfer, sendTransfer } from "../../src/wallets/owner/evmVault.vibe";
import { ownerMonthlyPage } from "../../src/wallets/owner/ownerMonthly.vibe";
import { type Answer, type OwnerVaultPage, type Saved, ownerVaultPage } from "../../src/wallets/owner/ownerVault.vibe";
import { provisionalMessages, provisionalVault } from "../../src/wallets/owner/provisionalVault.vibe";
import { creationOf } from "@repo/settlement/chain/evm/creation";
import { createVaultCalldata } from "@repo/settlement/chain/evm/factories";
import { fundingInstructions, registryProjectDigest } from "@repo/settlement/owner/ownerInstructions";
import { releaseMonthlyReserveCalldata } from "@repo/settlement/chain/evm/monthlyRoot";
import { parsePeriod } from "@repo/settlement/kernels/calendar";
import { AwardsDesk, awardsServices, checkCommitment, checkSavedRelease, connectOwner, connectReleaseOwner, followAwards, reviewRelease, sendRelease } from "../../src/screens/funding/awards/awards.vibe";
import { frozenMonth } from "../../src/screens/funding/awards/fixtures.ts";
import { OwnerVaultSetup } from "../../src/screens/funding/vault/VaultSetup.tsx";
import { SetupDesk, bountyFundsServices, checkRegistration, connectSetupWallet, createVault, readBountyFunds, reviewCreation, savedCreation, setupKey, setupRuntime, setupServices } from "../../src/wallets/owner/vaultSetup.vibe";

const account = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
const owner = account.address.toLowerCase();
const chainId = 8453;
const runtimeCode = "0x6080";
const factory = "0x00000000000000000000000000000000000000fa";
const factoryImplementation = "0x00000000000000000000000000000000000000f1";
const registrar = "0x00000000000000000000000000000000000000f2";
const feeRecipient = "0x00000000000000000000000000000000000000fe";
const projectWord: Hex = `0x${"5".repeat(64)}`;
const codeSha256 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array([0x60, 0x80]))), (byte) => byte.toString(16).padStart(2, "0")).join("");
const review: VaultReview = {
  codeSha256,
  implementation: undefined,
  factory: { address: factory, codeSha256, implementation: { address: factoryImplementation, codeSha256 }, registrar },
  feeRecipient,
  bindingDelaySeconds: 0n,
  purpose: "OrdinaryPurpose",
};
const nativeVault: EvmVault = { network: "base-mainnet", chainId: BigInt(chainId), vault: "0x00000000000000000000000000000000000000aa", asset: "0x0000000000000000000000000000000000000000", owner, review };
const tokenVault: EvmVault = { ...nativeVault, vault: "0x00000000000000000000000000000000000000ab", asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" };
const keys = { creation: "slop:vault-setup:v1:journey", transfer: `slop:vault-action:v1:base-mainnet:${nativeVault.vault}:${nativeVault.asset}` };
const batchKey = `slop:vault-action:v1:base-mainnet:${tokenVault.vault}:${tokenVault.asset}`;
const provisionalKey = `slop:vault-action:v1:base-mainnet:provisional:${tokenVault.vault}`;
const actor = 4242;
const zero = [0];
const quietPool: PoolFacts = { read: "PoolCurrent", monthlyPool: false, period: 0, amount: zero, priorAmount: zero, priorPending: false, freeNow: zero, monthStartRead: false, freeAtStart: zero, withdrawnSince: false, pledgeSupport: false, pledged: zero, hour: 0, freeAll: zero, earlierAmount: zero, lockedElsewhere: zero, heldSinceStart: zero };
const hash = (byte: string) => `0x${byte.repeat(64)}`;
const quantity = (value: bigint) => `0x${value.toString(16)}`;

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previousActEnvironment = environment.IS_REACT_ACT_ENVIRONMENT;
beforeAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
});
afterAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
});

const cleanups: Array<() => void> = [];
const networkFetch = globalThis.fetch.bind(globalThis);
let answering: ((path: string, method: string, body: BodyInit | null | undefined) => Response | Promise<Response> | undefined) | undefined;
const answeredFetch: typeof globalThis.fetch = (input, init) => {
  const path = new URL(input instanceof Request ? input.url : String(input), location.origin).pathname;
  const answer = answering?.(path, (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase(), init?.body);
  return answer === undefined ? networkFetch(input, init) : Promise.resolve(answer);
};
globalThis.fetch = answeredFetch;
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  sessionStorage.clear();
  document.body.replaceChildren();
});

interface Mined {
  readonly hash: string;
  readonly from: string;
  readonly to: string;
  readonly input: string;
  readonly value: string;
  readonly block: bigint;
  readonly transactionIndex: bigint;
  readonly logs: ReadonlyArray<{ address: string; topics: string[]; data: string }>;
}

function addressOf(text: string) {
  const parsed = evmAddress(text);
  if (parsed === undefined) throw new Error(`not an address ${text}`);
  return parsed;
}

const vaultKeys = [nativeVault, tokenVault].map((vault) => ({ vault, key: vaultKey({ owner: addressOf(owner), projectId: projectWord as never, asset: addressOf(vault.asset), purpose: "OrdinaryPurpose" }) }));

type Pledges = Map<number, { amount: bigint; open: boolean }>;
type LockBatchReport =
  | "multiple" | "sameBlock" | "reversedIndex" | "stale" | "conflictingHead" | "duplicate" | "wrongMembership"
  | "wrongChain" | "wrongReference" | "wrongDeposit" | "wrongPledge"
  | "legacySingleton" | "modernSingleton" | "wrongSingletonChain" | "nonAtomicSingleton"
  | "notSentWithReceipt" | "notSentWithMalformedReceipt" | "malformedPledgeBlock";

const monthAfter = (period: number, months: number) => {
  const index = Math.floor(period / 100) * 12 + (period % 100) - 1 + months;
  return Math.floor(index / 12) * 100 + (index % 12) + 1;
};

interface FactoryObservation {
  readonly code?: string;
  readonly slot?: string;
  readonly implementationCode?: string;
  readonly registrar?: `0x${string}`;
}

function fakeChain(options: {
  readonly atomic: boolean;
  readonly send: "mine" | "unclear" | "declined";
  readonly approved?: boolean;
  readonly estimateReverts?: { readonly call: string; readonly error: unknown };
  readonly pledges?: Pledges;
  readonly current?: number;
  readonly failReceipts?: boolean;
  readonly wallet?: string;
  readonly factoryObservation?: FactoryObservation;
  readonly lockBatch?: LockBatchReport;
  readonly batchRefusal?: () => Error;
  readonly walletOn?: number;
  readonly edit?: (call: { to: string; data: string }) => { to: string; data: string };
  readonly awardBatch?: "complete" | "partial" | "malformed-status";
  readonly awardProxy?: boolean;
  readonly free?: bigint;
  readonly decimals?: number;
  readonly balance?: bigint;
  readonly withdrawal?: { readonly seconds: bigint; readonly fee: bigint };
}) {
  let free = options.free ?? 10n ** 19n;
  let unsettled = 0n;
  let finalReadsLeft = Number.POSITIVE_INFINITY;
  let failing: { call: string; after: number; tag?: string | undefined } = { call: selector("totals"), after: Number.POSITIVE_INFINITY };
  const mined: Mined[] = [];
  const seen: string[] = [];
  let walletOn = options.walletOn ?? chainId;
  let finalized = options.lockBatch === "conflictingHead" ? 10n : 0n;
  let lockBatch: { readonly id: string; readonly entries: ReadonlyArray<Mined> } | undefined;
  const notSentWithReceipt = options.lockBatch === "notSentWithReceipt" || options.lockBatch === "notSentWithMalformedReceipt";
  const singleton = options.lockBatch === "legacySingleton" || options.lockBatch === "modernSingleton"
    || options.lockBatch === "wrongSingletonChain" || options.lockBatch === "nonAtomicSingleton" || notSentWithReceipt;
  const blockHash = (block: bigint) => options.lockBatch === "malformedPledgeBlock"
    && mined.some((entry) => entry.block === block && entry.input.startsWith(selector("pledgeMonths")))
    ? "0x0" : hash(block.toString(16).slice(-1));
  const vaultOf = (to: string) => [nativeVault, tokenVault].find((vault) => vault.vault === to.toLowerCase());
  const read = (to: string, data: string, tag: unknown): string => {
    if ((failing.tag === undefined || failing.tag === tag) && data.startsWith(failing.call) && --failing.after < 0) throw new Error("RPC timeout");
    const vault = vaultOf(to);
    if (to.toLowerCase() === factory) {
      if (data === encodeFunctionData({ abi: factoryAbi, functionName: "registrar" }))
        return encodeFunctionResult({ abi: factoryAbi, functionName: "registrar", result: options.factoryObservation?.registrar ?? registrar });
      const found = vaultKeys.find((entry) => data.toLowerCase() === encodeFunctionData({ abi: factoryAbi, functionName: "vaults", args: [entry.key] }).toLowerCase());
      return encodeAbiParameters([{ type: "address" }], [(found?.vault.vault ?? "0x0000000000000000000000000000000000000000") as Hex]);
    }
    if (vault === undefined) return encodeAbiParameters([{ type: "uint256" }], [data.startsWith("0x70a08231") ? options.balance ?? 10n ** 21n : data.startsWith("0xdd62ed3e") && (options.approved === true || mined.some((entry) => entry.input.startsWith("0x095ea7b3"))) ? 10n ** 21n : 0n]);
    const name = escrowAbi.find((item) => item.type === "function" && data.startsWith(selector(item.name)));
    if (name === undefined || name.type !== "function") throw new Error(`unexpected call ${data}`);
    if (name.name === "totals") {
      const held = tag === "latest" ? free + unsettled : free;
      if (tag === "finalized" && --finalReadsLeft === 0) settle();
      return encodeFunctionResult({ abi: escrowAbi, functionName: "totals", result: [held, 0n, 0n, 0n, 0n, held, 0n, 0n, 0n, held] });
    }
    if (name.name === "token") return encodeFunctionResult({ abi: escrowAbi, functionName: "token", result: vault.asset as Hex });
    if (name.name === "decimals") return encodeFunctionResult({ abi: escrowAbi, functionName: "decimals", result: options.decimals ?? (vault === nativeVault ? 18 : 6) });
    if (name.name === "owner") return encodeFunctionResult({ abi: escrowAbi, functionName: "owner", result: owner as Hex });
    if (name.name === "feeRecipient") return encodeFunctionResult({ abi: escrowAbi, functionName: "feeRecipient", result: feeRecipient });
    if (name.name === "factory") return encodeFunctionResult({ abi: escrowAbi, functionName: "factory", result: factory });
    if (name.name === "bindingDelay") return encodeFunctionResult({ abi: escrowAbi, functionName: "bindingDelay", result: 0n });
    if (name.name === "purpose") return encodeFunctionResult({ abi: escrowAbi, functionName: "purpose", result: 0 });
    if (name.name === "projectId") return encodeFunctionResult({ abi: escrowAbi, functionName: "projectId", result: projectWord });
    if (name.name === "awards") return encodeFunctionResult({ abi: escrowAbi, functionName: "awards", result: [0n, 0n, 0n, hash("0") as Hex, 0n, false] });
    const pledges = options.pledges;
    if (pledges !== undefined && name.name === "currentPeriod") return encodeFunctionResult({ abi: escrowAbi, functionName: "currentPeriod", result: options.current ?? 0 });
    if (pledges !== undefined && name.name === "openPledgedGross") return encodeFunctionResult({ abi: escrowAbi, functionName: "openPledgedGross", result: [...pledges.values()].reduce((sum, pledge) => (pledge.open ? sum + pledge.amount : sum), 0n) });
    if (pledges !== undefined && name.name === "monthPledges") {
      const [period] = decodeFunctionData({ abi: escrowAbi, data: data as Hex }).args as unknown as [number];
      const found = pledges.get(period);
      return encodeFunctionResult({ abi: escrowAbi, functionName: "monthPledges", result: [found?.amount ?? 0n, found?.open ?? false] });
    }
    if (pledges === undefined && ["currentPeriod", "openPledgedGross", "monthPledges"].includes(name.name)) throw Object.assign(new Error("execution reverted"), { code: 3, data: "0x" });
    throw new Error(`unexpected getter ${name.name}`);
  };
  const mine = (transaction: { from?: string; to: string; data: string; value?: string }, block = BigInt(mined.length + 10), transactionIndex = 0n) => {
    if (options.pledges !== undefined && options.failReceipts !== true && (transaction.data.startsWith(selector("pledgeMonths")) || transaction.data.startsWith(selector("expirePledge")))) {
      const decoded = decodeFunctionData({ abi: escrowAbi, data: transaction.data as Hex });
      const args = decoded.args as unknown as ReadonlyArray<number | bigint>;
      if (decoded.functionName === "pledgeMonths") for (let index = 0; index < Number(args[1]); index++) options.pledges.set(monthAfter(Number(args[0]), index), { amount: BigInt(args[2] ?? 0n), open: true });
      else options.pledges.set(Number(args[0]), { amount: options.pledges.get(Number(args[0]))?.amount ?? 0n, open: false });
    }
    const vault = vaultOf(transaction.to);
    const amount = transaction.data.startsWith(selector("deposit")) ? BigInt(`0x${transaction.data.slice(10)}`) : 0n;
    const setting = transaction.data.startsWith(selector("setMonthlyCommitment")) ? (decodeFunctionData({ abi: escrowAbi, data: transaction.data as Hex }).args as unknown as readonly [bigint, boolean]) : undefined;
    const award = transaction.data.startsWith(selector("commitAward")) ? (decodeFunctionData({ abi: escrowAbi, data: transaction.data as Hex }).args as unknown as readonly [Hex, bigint, bigint, Hex]) : undefined;
    const logs = vault === undefined ? []
      : award !== undefined ? [{ address: vault.vault, topics: [EVENT_TOPICS.AwardCommitted, award[0], pad(quantity(award[1]) as Hex)], data: encodeAbiParameters([{ type: "uint128" }, { type: "uint128" }, { type: "bytes32" }], [award[2], ordinaryFeeBase(award[2]), award[3]]) }]
      : setting !== undefined ? [{ address: vault.vault, topics: [EVENT_TOPICS.MonthlyCommitmentSet], data: encodeAbiParameters([{ type: "uint128" }, { type: "bool" }], [setting[0], setting[1]]) }]
      : options.withdrawal !== undefined && transaction.data.startsWith(selector("withdrawUnused")) ? [{ address: vault.vault, topics: [EVENT_TOPICS.UnusedWithdrawn, pad(owner as Hex)], data: encodeAbiParameters([{ type: "uint128" }, { type: "uint128" }, { type: "uint128" }], [BigInt(`0x${transaction.data.slice(10)}`), BigInt(`0x${transaction.data.slice(10)}`) - options.withdrawal.fee, options.withdrawal.fee]) }]
      : amount === 0n ? [] : [{ address: vault.vault, topics: [EVENT_TOPICS.Deposited, pad(owner as Hex)], data: encodeAbiParameters([{ type: "uint128" }], [amount]) }];
    const entry = { hash: hash((mined.length + 1).toString(16)), from: (transaction.from ?? options.wallet ?? owner).toLowerCase(), to: transaction.to, input: transaction.data, value: transaction.value ?? "0x0", block, transactionIndex, logs };
    mined.push(entry);
    return entry;
  };
  const previousLock = options.lockBatch === "stale" ? [
    mine({ to: tokenVault.vault, data: depositCalldata(3_000_000n) }),
    mine({ to: tokenVault.vault, data: pledgeMonthsCalldata(options.current ?? 0, 1, 2_000_000n) }),
  ] : undefined;
  const receipt = (entry: Mined) => ({
    status: options.awardBatch === "malformed-status" ? "0x2" : options.failReceipts === true ? "0x0" : "0x1",
    transactionHash: entry.hash,
    blockNumber: quantity(entry.block),
    blockHash: blockHash(entry.block),
    transactionIndex: quantity(entry.transactionIndex),
    logs: options.failReceipts === true ? [] : entry.logs.map((log, index) => ({ ...log, blockNumber: quantity(entry.block), blockHash: blockHash(entry.block), transactionHash: entry.hash, logIndex: quantity(BigInt(index)), removed: false })),
  });
  const provider = {
    request({ method, params = [] }: { method: string; params?: ReadonlyArray<unknown> }) {
      seen.push(method);
      const [first] = params as ReadonlyArray<Record<string, string>>;
      if (method === "eth_requestAccounts" || method === "eth_accounts") return Promise.resolve([options.wallet ?? account.address]);
      if (method === "eth_chainId") return Promise.resolve(quantity(BigInt(walletOn)));
      if (method === "wallet_switchEthereumChain") {
        walletOn = Number(first?.chainId);
        return Promise.resolve(null);
      }
      if (method === "eth_call") {
        try {
          return Promise.resolve(read(String(first?.to), String(first?.data), params[1]));
        } catch (error) {
          return Promise.reject(error instanceof Error ? error : new Error(String(error)));
        }
      }
      if (method === "eth_getBalance") return Promise.resolve(quantity(free));
      if (method === "eth_estimateGas") {
        if (options.estimateReverts !== undefined && String(first?.data).startsWith(options.estimateReverts.call)) return Promise.reject(options.estimateReverts.error instanceof Error ? options.estimateReverts.error : new Error(String(options.estimateReverts.error)));
        return Promise.resolve("0x5208");
      }
      if (method === "wallet_getCapabilities") return Promise.resolve(options.atomic ? { [quantity(BigInt(chainId))]: { atomic: { status: "supported" } } } : {});
      if (method === "eth_sendTransaction") {
        if (options.send === "unclear") return Promise.reject(new Error("RPC timeout"));
        if (options.send === "declined") return Promise.reject(Object.assign(new Error("User rejected the request"), { code: 4001 }));
        const asked = first as unknown as { to: string; data: string; value?: string };
        return Promise.resolve(mine({ ...asked, ...options.edit?.(asked) }).hash);
      }
      if (method === "wallet_sendCalls") {
        if (options.batchRefusal !== undefined) return Promise.reject(options.batchRefusal());
        const calls = (first as unknown as { calls: ReadonlyArray<{ to: string; data: string; value?: string }> }).calls;
        if (options.awardBatch !== undefined) {
          if ((first as unknown as { atomicRequired: boolean }).atomicRequired !== true || calls.some((call) => call.value !== "0x0"))
            return Promise.reject(new Error("The award request must be atomic and attach no value"));
          const entries = calls.map((call) => mine(call));
          const last = entries.at(-1);
          if (last === undefined) return Promise.reject(new Error("No requested award calls"));
          const allLogs = entries.flatMap((entry) => entry.logs);
          const single = { ...last, logs: options.awardBatch === "partial" ? allLogs.slice(0, -1) : allLogs };
          mined.splice(mined.length - entries.length, entries.length, single);
          lockBatch = { id: `0x${"a".repeat(128)}`, entries: [single] };
          return Promise.resolve({ id: lockBatch.id });
        }
        const sharedBlock = options.lockBatch === "sameBlock" || options.lockBatch === "reversedIndex" ? BigInt(mined.length + 10) : undefined;
        const entries = previousLock ?? calls.map((call, index) => {
          const submitted = options.lockBatch === "wrongPledge" && call.data.startsWith(selector("pledgeMonths"))
            ? { ...call, data: pledgeMonthsCalldata(options.current ?? 0, 1, 2_000_001n) }
            : call;
          return sharedBlock === undefined ? mine(submitted) : mine(submitted, sharedBlock, BigInt(index));
        });
        const last = entries.at(-1);
        if (last === undefined || options.lockBatch === undefined) {
          if (last !== undefined) {
            mined[mined.length - 1] = { ...last, logs: [...last.logs, ...entries.slice(0, -1).flatMap((entry) => entry.logs)] };
          }
          return Promise.resolve({ id: `batch-${last?.hash ?? ""}` });
        }
        const id = previousLock === undefined ? `0x${last.hash.slice(2).padStart(128, "0")}` : `0x${"b".repeat(128)}`;
        if (singleton) {
          const single = { ...last, logs: entries.flatMap((entry) => entry.logs) };
          mined.splice(mined.length - entries.length, entries.length, single);
          lockBatch = { id, entries: [single] };
        } else {
          lockBatch = { id, entries };
        }
        return Promise.resolve({ id });
      }
      if (method === "wallet_getCallsStatus") {
        const reference = String(params[0]);
        if (lockBatch === undefined) return Promise.resolve({ status: 200, receipts: [{ transactionHash: reference.slice(6) }] });
        if (reference !== lockBatch.id) return Promise.resolve({ status: 400 });
        if (options.lockBatch === "legacySingleton") return Promise.resolve({ status: 200, receipts: lockBatch.entries.map((entry) => ({ transactionHash: entry.hash })) });
        const [firstEntry, secondEntry, ...remaining] = lockBatch.entries;
        let entries = lockBatch.entries;
        if (options.lockBatch === "duplicate" && secondEntry !== undefined) entries = [secondEntry, secondEntry, ...remaining];
        if (options.lockBatch === "reversedIndex" && firstEntry !== undefined && secondEntry !== undefined) entries = [secondEntry, firstEntry, ...remaining];
        const reportChain = options.lockBatch === "sameBlock" ? `0x0${chainId.toString(16)}` : quantity(BigInt(chainId));
        const receipts = entries.map((entry) => ({
          transactionHash: entry.hash,
          blockNumber: quantity(entry.block),
          blockHash: blockHash(entry.block),
          status: options.failReceipts === true ? "0x0" : "0x1",
          gasUsed: "0x5208",
          logs: options.failReceipts === true ? [] : entry.logs,
        }));
        return Promise.resolve({
          version: "2.0.0",
          id: options.lockBatch === "wrongReference" ? `0x${"f".repeat(128)}` : lockBatch.id,
          chainId: options.lockBatch === "wrongChain" || options.lockBatch === "wrongSingletonChain" ? "0x1" : reportChain,
          status: notSentWithReceipt ? 400 : options.failReceipts === true || options.awardBatch === "malformed-status" ? 500 : 200,
          atomic: options.lockBatch !== "nonAtomicSingleton",
          receipts: options.lockBatch === "notSentWithMalformedReceipt" ? receipts[0] : receipts,
        });
      }
      if (method === "eth_getTransactionReceipt") {
        const entry = mined.find((item) => item.hash === params[0]);
        return Promise.resolve(entry === undefined ? null : receipt(entry));
      }
      if (method === "eth_getTransactionByHash") {
        const entry = mined.find((item) => item.hash === params[0]);
        if (entry === undefined) return Promise.resolve(null);
        const wrongDeposit = options.lockBatch === "wrongDeposit" && entry.input.startsWith(selector("deposit"));
        return Promise.resolve({
          hash: entry.hash,
          from: entry.from,
          to: entry.to,
          input: wrongDeposit ? depositCalldata(3_000_001n) : entry.input,
          value: entry.value,
          blockNumber: quantity(entry.block),
          blockHash: blockHash(entry.block),
          transactionIndex: quantity(entry.transactionIndex),
        });
      }
      if (method === "eth_getBlockByNumber") {
        if (params[0] === "latest" && options.lockBatch === "legacySingleton") return Promise.resolve(null);
        const block = params[0] === "latest" ? mined.at(-1)?.block ?? 9n : params[0] === "finalized" ? finalized : BigInt(String(params[0]));
        const transactions = mined.filter((entry) => entry.block === block).map((entry) =>
          options.lockBatch === "wrongMembership" && entry.input.startsWith(selector("deposit")) ? hash("f") : entry.hash);
        return Promise.resolve({ number: quantity(block), hash: blockHash(block), timestamp: quantity(options.withdrawal?.seconds ?? 0x6a540000n), transactions });
      }
      if (method === "eth_getCode") {
        if (params[0] === factory) return Promise.resolve(options.factoryObservation?.code ?? runtimeCode);
        if (params[0] === factoryImplementation) return Promise.resolve(options.factoryObservation?.implementationCode ?? runtimeCode);
        return Promise.resolve(runtimeCode);
      }
      if (method === "eth_getStorageAt") {
        const implementation = encodeAbiParameters([{ type: "address" }], [factoryImplementation]);
        return Promise.resolve(params[0] === factory ? options.factoryObservation?.slot ?? implementation : options.awardProxy && params[0] === tokenVault.vault ? implementation : `0x${"0".repeat(64)}`);
      }
      return Promise.reject(Object.assign(new Error(`unsupported ${method}`), { code: 4200 }));
    },
  };
  const receive = (amount: bigint) => {
    free += amount;
  };
  const arrive = (amount: bigint) => {
    unsettled += amount;
  };
  const settle = () => {
    free += unsettled;
    unsettled = 0n;
  };
  const settleAfterReads = (count: number) => {
    finalReadsLeft = count;
  };
  const failReadsAfter = (after: number, call: string = selector("totals"), tag?: string) => {
    failing = { call, after, tag };
  };
  return { provider, seen, mined, receive, arrive, settle, settleAfterReads, failReadsAfter, mineCreation: () => mine({ to: factory, data: "0x" }).hash, mineCall: (call: { to: string; data: string }) => mine(call).hash, finalize: (through = BigInt(mined.length + 100)) => { finalized = through; } };
}

function selector(name: string): string {
  const item = escrowAbi.find((entry) => entry.type === "function" && entry.name === name);
  if (item === undefined || item.type !== "function") throw new Error(`no function ${name}`);
  return toFunctionSelector(item);
}

function started() {
  const runtime = ManagedRuntime.make(Layer.mergeAll(walletChoiceServices, webCrypto));
  cleanups.push(() => void runtime.dispose());
  return runtime;
}

function announce(uuid: string, provider: unknown, name = "Owner wallet") {
  window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid, name, rdns: "test.owner", icon: "data:image/svg+xml,<svg/>" }, provider }) }));
}

const setupTerms = (projectId: string) => ({ projectId, purpose: "ordinary" as const, rewardAsset: undefined, rewardDecimals: undefined, monthlyCapMinor: "250000000", monthlyCapDisplay: "250 USDC" });

type Requested = { readonly method: string; readonly params?: ReadonlyArray<unknown> };

function signingWallet(answer: (message: Hex) => Promise<string> = (message) => account.signMessage({ message: { raw: message } })) {
  const asked: string[] = [];
  const wallet = {
    asked,
    selected: account.address as string | undefined,
    request: ({ method, params = [] }: Requested) => {
      asked.push(method);
      if (method === "eth_requestAccounts" || method === "eth_accounts") return Promise.resolve(wallet.selected === undefined ? [] : [wallet.selected]);
      if (method === "personal_sign") return answer(params[0] as Hex);
      return Promise.reject(Object.assign(new Error(`unsupported ${method}`), { code: 4200 }));
    },
  };
  return wallet;
}

function monthLater() {
  const later = Date.now() + 40 * 86_400_000;
  const clock = vi.spyOn(Date, "now").mockImplementation(() => later);
  cleanups.push(() => clock.mockRestore());
}

function storageFailsOnSend(provider: { readonly request: (asked: Requested) => Promise<unknown> }) {
  const descriptor = Object.getOwnPropertyDescriptor(Storage.prototype, "setItem");
  cleanups.push(() => {
    if (descriptor !== undefined) Object.defineProperty(Storage.prototype, "setItem", descriptor);
  });
  return {
    request: (asked: Requested) => {
      if (asked.method === "eth_sendTransaction")
        Storage.prototype.setItem = () => {
          throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
        };
      return provider.request(asked);
    },
  };
}

const ownerWalletId = Effect.map(Effect.flatMap(WalletChoice, (choice) => choice.current()), (offers) => offers.find((offer) => offer.name === "Owner wallet")?.id ?? 0);

function Follower({ runtime, page, account }: { runtime: ReturnType<typeof started>; page: OwnerVaultPage; account: number }) {
  useFollowed(runtime, `follow:${account}`, () => page.follow(account));
  return null;
}

function followAs(runtime: ReturnType<typeof started>, page: OwnerVaultPage) {
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  cleanups.push(() => root.unmount());
  return async (account: number) => {
    await act(() => Promise.resolve(root.render(<Follower runtime={runtime} page={page} account={account} />)));
    await expect.poll(async () => (await runtime.runPromise(page.machine.get())).owner).toBe(account);
    return runtime.runPromise(page.machine.get());
  };
}

const connected = Effect.gen(function* () {
  const choice = yield* WalletChoice;
  const id = (yield* choice.current()).find((offer) => offer.name === "Owner wallet")?.id ?? 0;
  return yield* connectEvm(id, false);
});

// spec/frontend/ownerVault.md, "Story: Create and register the vault without asking the wallet twice"; spec/frontend/ownerVault.md, "A flow sends only after storage saves its attempt"; spec/frontend/ownerVault.md, "A wallet reply settles only its own attempt; an unclear one waits for the owner"; spec/frontend/ownerVault.md, "Only a finalized matching result registers or counts, and a refusal or failed read keeps the saved request"; spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission"; spec/settlement/ownerTransactions.md, "Only the exact finalized submitted transaction completes the request"
describe("Owner vault registration", () => {
  // spec/frontend/composition.md, "A focus identity refresh changes the account only through sign-in or sign-out"
  it("owner deposits once, sign-out/sign-in resumes check, finalized clears slot", async () => {
    const chain = fakeChain({ atomic: false, send: "mine" });
    const runtime = started();
    const { page, check, ...result } = await runtime.runPromise(Effect.gen(function* () {
      announce("6f8a1f3e-5a2b-4c7d-8e9f-0a1b2c3d4e5f", chain.provider);
      const connection = yield* connected;
      const page = yield* ownerVaultPage(sessionSlots(), keys, true);
      yield* page.follow(actor);
      yield* page.review("Transfer", 0n, quietPool, unreadLocks, "");
      let savedBeforePrompt: string | null = null;
      const sent = yield* page.submit("Transfer", (beforePrompt) =>
        sendTransfer(connection, nativeVault, "deposit", "send", "5", "finalized", (plan) => Effect.tap(beforePrompt(plan), () => Effect.sync(() => { savedBeforePrompt = sessionStorage.getItem(keys.transfer); }))));
      const check = (saved: Saved) => Effect.map(checkTransfer(connection, nativeVault, "deposit", "send", 5n * 10n ** 18n, saved.plan, saved.attempt.hash), (status): Answer => (status === "finalized" ? "FinalRead" : status === "received" ? "IncludedRead" : status === "failed" || status === "noVault" ? "Reverted" : "StillPending")).pipe(Effect.orElseSucceed((): Answer => "ReadFailed"));
      const included = yield* page.ask("Transfer", "OwnerCheck", check);
      return { page, check, sent, savedBeforePrompt, included: [included.notice, included.transfer.phase], kept: sessionStorage.getItem(keys.transfer) !== null };
    }));
    const follow = followAs(runtime, page);
    const shown = await follow(actor);
    const signedOut = await follow(0);
    const back = await follow(actor);
    chain.finalize();
    const final = await runtime.runPromise(page.autoCheck("Transfer", () => 0, check));
    expect(result.sent).toBe(chain.mined[0]?.hash);
    const savedRecord = JSON.parse(String(result.savedBeforePrompt)) as { account?: number; request?: string; plan: string };
    expect(savedRecord).toMatchObject({ account: actor, request: "transfer" });
    expect(JSON.parse(savedRecord.plan)).toEqual({ kind: "evmCall", from: owner, chainId: quantity(BigInt(chainId)), to: nativeVault.vault, data: chain.mined[0]?.input, value: quantity(5n * 10n ** 18n) });
    expect({
      ...result,
      followed: [shown.transfer.phase, signedOut.transfer.phase, back.transfer.phase, back.transfer.slot.hash === result.sent],
      final: [final.notice, final.transfer.phase],
      after: sessionStorage.getItem(keys.transfer),
      sends: chain.seen.filter((method) => method === "eth_sendTransaction").length,
    }).toMatchObject({
      included: ["Received", "Sent"],
      kept: true,
      followed: ["Sent", "Idle", "Sent", true],
      final: ["Counted", "Done"],
      after: null,
      sends: 1,
    });
  });

  it("a reload after an unclear send recovers the saved request for the same account without asking the wallet again", async () => {
    const chain = fakeChain({ atomic: false, send: "unclear" });
    const runtime = started();
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce("7a9b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", chain.provider);
      const connection = yield* connected;
      const first = yield* ownerVaultPage(sessionSlots(), keys, true);
      yield* first.follow(actor);
      yield* first.review("Transfer", 0n, quietPool, unreadLocks, "");
      const send = (page: typeof first) => Effect.match(page.submit("Transfer", (beforePrompt) => sendTransfer(connection, nativeVault, "deposit", "send", "5", "finalized", beforePrompt)), { onFailure: (error) => error._tag, onSuccess: () => "sent" });
      const unclear = yield* send(first);
      const reloaded = yield* ownerVaultPage(sessionSlots(), keys, true);
      const other = yield* reloaded.follow(actor + 1);
      const none = yield* reloaded.follow(0);
      const same = yield* reloaded.follow(actor);
      const resend = yield* Effect.match(reloaded.review("Transfer", 0n, quietPool, unreadLocks, ""), { onFailure: (error) => error._tag, onSuccess: (state) => state.transfer.phase });
      const unsent = yield* reloaded.confirmUnsent("Transfer");
      return { unclear, otherPhase: other.transfer.phase, nonePhase: none.transfer.phase, samePhase: same.transfer.phase, resend, afterConfirm: [unsent.transfer.phase, sessionStorage.getItem(keys.transfer)], sends: chain.seen.filter((method) => method === "eth_sendTransaction").length };
    }));
    expect(result).toEqual({ unclear: "VaultUncertain", otherPhase: "Idle", nonePhase: "Idle", samePhase: "Unclear", resend: "VaultRefused", afterConfirm: ["Reviewed", null], sends: 1 });
  });

  // spec/frontend/vaultLocks.md, "A vault with month locks refuses a withdrawal into its locked funds before the wallet is asked, and Slop's own guard covers what no lock does"
  it("a withdrawal whose gas estimate the vault refuses as locked funds says so in plain words, saves nothing and asks the wallet nothing", async () => {
    const refusal = Object.assign(new Error("Internal JSON-RPC error."), { code: -32603, data: { code: 3, message: "execution reverted", data: PLEDGED_FUNDS_SELECTOR } });
    const chain = fakeChain({ atomic: false, send: "mine", estimateReverts: { call: selector("withdrawUnused"), error: refusal } });
    const runtime = started();
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce("5e7f0a1b-2c3d-4e5f-8a6b-7c8d9e0f1a2b", chain.provider);
      const connection = yield* connected;
      const page = yield* ownerVaultPage(sessionSlots(), keys, true);
      yield* page.follow(actor);
      yield* page.review("Transfer", 10n ** 18n, quietPool, unreadLocks, "");
      const refused = yield* Effect.match(page.submit("Transfer", (beforePrompt) => sendTransfer(connection, nativeVault, "withdraw", "send", "1", "finalized", beforePrompt)), { onFailure: (error) => error.message, onSuccess: () => "sent" });
      return { refused, saved: sessionStorage.getItem(keys.transfer), phase: (yield* page.machine.get()).transfer.phase, prompts: chain.seen.filter((method) => method === "eth_sendTransaction").length };
    }));
    expect(result).toEqual({ refused: lockedFundsText, saved: null, phase: "Reviewed", prompts: 0 });
  });

  // spec/settlement/escrow.md, "Only the owner withdraws unused free funds, to itself, less a 2% fee rounded up"
  it.each([
    ["2%", "the last second of 2026", "OrdinaryPurpose", 1_798_761_599n, 2n, "finalized"],
    ["10%", "the last second of 2026", "OrdinaryPurpose", 1_798_761_599n, 10n, evmVaultMessages.notRequest],
    ["2%", "the first second of 2027", "OrdinaryPurpose", 1_798_761_600n, 2n, "finalized"],
    ["10%", "the first second of 2027", "OrdinaryPurpose", 1_798_761_600n, 10n, evmVaultMessages.notRequest],
    ["2%", "the first second of 2027", "BountyPurpose", 1_798_761_600n, 2n, "finalized"],
    ["10%", "the first second of 2027", "BountyPurpose", 1_798_761_600n, 10n, evmVaultMessages.notRequest],
  ] as const)("a withdrawal charged %s in %s from a vault of %s is checked against the 2% fee", async (_rate, _second, purpose, seconds, hundredths, outcome) => {
    const gross = 10n ** 18n;
    const chain = fakeChain({ atomic: false, send: "mine", withdrawal: { seconds, fee: gross * hundredths / 100n } });
    const checked = await started().runPromise(Effect.gen(function* () {
      announce("6a8b0c1d-3e4f-4a5b-8c7d-9e0f1a2b3c4d", chain.provider);
      const connection = yield* connected;
      let plan: OwnerPlan | undefined;
      const sent = yield* sendTransfer(connection, nativeVault, "withdraw", "send", "1", "finalized", (call) => Effect.sync(() => { plan = call; }));
      chain.finalize();
      return yield* Effect.match(checkTransfer(connection, { ...nativeVault, review: { ...review, purpose } }, "withdraw", "send", gross, plan, sent), { onFailure: (error) => error.message, onSuccess: (status) => status });
    }));
    expect(checked).toBe(outcome);
  });

  // spec/settlement/ownerTransactions.md, "A request is reviewed against current authority and becomes a fixed plan"
  it.each([
    ["runtime", { code: "0x6081" }, "Escrow factory code does not match reviewed deployment"],
    ["implementation slot", { slot: `0x${"0".repeat(64)}` }, "Escrow implementation does not match reviewed deployment"],
    ["implementation runtime", { implementationCode: "0x6081" }, "Escrow implementation does not match reviewed deployment"],
    ["registrar", { registrar: factoryImplementation }, "Escrow asset, factory or registrar does not match reviewed deployment"],
  ] as const)("a changed factory %s refuses before saving or asking the owner wallet", async (_name, factoryObservation, message) => {
    const chain = fakeChain({ atomic: false, send: "mine", factoryObservation });
    const result = await started().runPromise(Effect.gen(function* () {
      announce("f327a18b-2e62-4beb-9c1d-c4a94c6aab21", chain.provider);
      const connection = yield* connected;
      const page = yield* ownerVaultPage(sessionSlots(), keys, true);
      yield* page.follow(actor);
      yield* page.review("Transfer", 0n, quietPool, unreadLocks, "");
      const refused = yield* Effect.match(page.submit("Transfer", (beforePrompt) => sendTransfer(connection, nativeVault, "deposit", "send", "5", "finalized", beforePrompt)), { onFailure: (error) => error.message, onSuccess: () => "sent" });
      return { refused, saved: sessionStorage.getItem(keys.transfer) !== null, phase: (yield* page.machine.get()).transfer.phase };
    }));
    expect({ ...result, prompts: chain.seen.filter((method) => method === "eth_sendTransaction").length })
      .toEqual({ refused: message, saved: false, phase: "Reviewed", prompts: 0 });
  });
});

const otherAddress = `0x${"5".repeat(40)}`;
const mismatch = "This transaction does not match the pending wallet action. Check its hash in your wallet.";
const editedApproval = (token: string, spender: string, amount: bigint) => (call: { to: string; data: string }) =>
  call.data.startsWith(toFunctionSelector("approve(address,uint256)")) ? { to: token, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [spender as Hex, amount] }) } : call;
const editedCaps = [
  { edited: "a raised spending cap", token: tokenVault.asset, spender: tokenVault.vault, amount: 2_000_000n * 5n, settled: true },
  { edited: "a lowered spending cap", token: tokenVault.asset, spender: tokenVault.vault, amount: 2_000_000n - 1n, settled: false },
  { edited: "another spender", token: tokenVault.asset, spender: otherAddress, amount: 2_000_000n * 5n, settled: false },
  { edited: "another token", token: otherAddress, spender: tokenVault.vault, amount: 2_000_000n * 5n, settled: false },
];

// spec/frontend/batchedDeposit.md, "Story: Offer one atomic request only on a wallet that already supports it"; spec/frontend/batchedDeposit.md, "Capabilities that require a wallet upgrade use the separate-signature path"; spec/frontend/batchedDeposit.md, "Wallet references identify later lookups and uncertainty preserves the intent"; spec/frontend/batchedDeposit.md, "Included or missing-event evidence leaves verification pending"
describe("Atomic batch deposit", () => {
  it("atomic wallet approves and deposits once and reload resumes until finalized", async () => {
    const chain = fakeChain({ atomic: true, send: "mine" });
    const runtime = started();
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce("8b0c3d4e-5f6a-4b7c-9d8e-0f1a2b3c4d5e", chain.provider);
      const connection = yield* connected;
      const flow = yield* batchFlow(sessionSlots(), batchKey);
      const review = yield* reviewTransfer(connection, tokenVault, "deposit", "2", "finalized");
      yield* flow.review(actor, review);
      const referenced = yield* flow.send(connection, tokenVault, "2", "finalized");
      const savedIntent = sessionStorage.getItem(batchKey);
      const reloaded = yield* batchFlow(sessionSlots(), batchKey);
      const resumed = yield* reloaded.machine.get();
      const again = yield* Effect.match(reloaded.send(connection, tokenVault, "2", "finalized"), { onFailure: (error) => error._tag, onSuccess: (state) => state.phase });
      const named = yield* reloaded.lookup(connection, tokenVault);
      const pending = yield* reloaded.observe(connection, tokenVault, 2_000_000n);
      chain.finalize();
      const verified = yield* reloaded.observe(connection, tokenVault, 2_000_000n);
      return {
        capability: review.batch,
        phases: [referenced.phase, resumed.phase, named.phase, pending.phase, verified.phase],
        sameReference: resumed.reference === referenced.reference && resumed.digest === referenced.digest,
        again,
        savedIntent: savedIntent !== null,
        cleared: sessionStorage.getItem(batchKey),
        batches: chain.seen.filter((method) => method === "wallet_sendCalls").length,
      };
    }));
    expect(result).toEqual({ capability: true, phases: ["WalletReference", "WalletReference", "HashKnown", "HashKnown", "Verified"], sameReference: true, again: "BatchStopped", savedIntent: true, cleared: null, batches: 1 });
  });

  it.each([
    { reply: "direct capability refusal", error: Object.assign(new Error("Wallet capability unavailable"), { code: 5700 }), phase: "Separate", resumed: "Unreviewed", failure: "BatchStopped", retained: false },
    { reply: "nested capability code", error: Object.assign(new Error("The reply was lost"), { code: -32603, cause: { code: 5700 } }), phase: "Uncertain", resumed: "Uncertain", failure: "BatchStopped", retained: true },
    { reply: "user decline", error: Object.assign(new Error("Declined"), { code: 4001 }), phase: "Declined", resumed: "Unreviewed", failure: "WalletDeclined", retained: false },
  ])("registered vault batch fallback handles $reply and preserves the saved intent when uncertain", async ({ error, phase, resumed, failure, retained }) => {
    let savedAtPrompt: string | null = null;
    const chain = fakeChain({ atomic: true, send: "mine", batchRefusal: () => {
      savedAtPrompt = sessionStorage.getItem(batchKey);
      return error;
    } });
    const runtime = started();
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce(crypto.randomUUID(), chain.provider);
      const connection = yield* connected;
      const flow = yield* batchFlow(sessionSlots(), batchKey);
      yield* flow.review(actor, yield* reviewTransfer(connection, tokenVault, "deposit", "2", "finalized"));
      const outcome = yield* Effect.match(flow.send(connection, tokenVault, "2", "finalized"), { onFailure: (stopped) => stopped._tag, onSuccess: (state) => state.phase });
      const after = (yield* flow.machine.get()).phase;
      const reloaded = yield* batchFlow(sessionSlots(), batchKey);
      const recovered = (yield* reloaded.machine.get()).phase;
      const again = yield* Effect.exit(reloaded.send(connection, tokenVault, "2", "finalized"));
      return { outcome, after, recovered, blocked: Exit.isFailure(again), slot: sessionStorage.getItem(batchKey) };
    }));
    expect(savedAtPrompt).not.toBeNull();
    expect(result).toEqual({ outcome: failure, after: phase, recovered: resumed, blocked: true, slot: retained ? savedAtPrompt : null });
    expect(chain.seen.filter((method) => method === "wallet_sendCalls" || method === "eth_sendTransaction")).toEqual(["wallet_sendCalls"]);
  });

  // spec/frontend/batchedDeposit.md, "A separate approval proceeds at canonical inclusion and never counts as funding"; spec/frontend/ownerVault.md, "Only a finalized matching result registers or counts, and a refusal or failed read keeps the saved request"
  it("separate approval proceeds at inclusion and deposit counts at finality", async () => {
    const options = { atomic: false, send: "mine" as const, approved: false };
    const chain = fakeChain(options);
    const runtime = started();
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce("2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", chain.provider);
      const connection = yield* connected;
      const page = yield* ownerVaultPage(sessionSlots(), { creation: keys.creation, transfer: batchKey }, true);
      yield* page.follow(actor);
      const first = yield* reviewTransfer(connection, tokenVault, "deposit", "2", "finalized");
      yield* page.review("Transfer", 0n, quietPool, unreadLocks, "");
      yield* page.submit("Transfer", (beforePrompt) => sendTransfer(connection, tokenVault, "deposit", "approve", "2", "finalized", beforePrompt));
      const checkStep = (step: "approve" | "send") => (saved: Saved) => Effect.map(checkTransfer(connection, tokenVault, "deposit", step, 2_000_000n, saved.plan, saved.attempt.hash), (status): Answer => (status === "finalized" || status === "approvalConfirmed" ? "FinalRead" : status === "received" ? "IncludedRead" : status === "failed" || status === "noVault" ? "Reverted" : "StillPending")).pipe(Effect.orElseSucceed((): Answer => "ReadFailed"));
      const approved = yield* page.ask("Transfer", "OwnerCheck", checkStep("approve"));
      options.approved = true;
      const second = yield* reviewTransfer(connection, tokenVault, "deposit", "2", "finalized");
      yield* page.review("Transfer", 0n, quietPool, unreadLocks, "");
      yield* page.submit("Transfer", (beforePrompt) => sendTransfer(connection, tokenVault, "deposit", "send", "2", "finalized", beforePrompt));
      const included = yield* page.ask("Transfer", "OwnerCheck", checkStep("send"));
      chain.finalize();
      const counted = yield* page.autoCheck("Transfer", () => 0, checkStep("send"));
      return {
        needed: [first.approvalNeeded, second.approvalNeeded],
        approved: [approved.notice, approved.transfer.phase],
        included: [included.notice, included.transfer.phase],
        counted: [counted.notice, counted.transfer.phase, sessionStorage.getItem(batchKey)],
        prompts: chain.seen.filter((method) => method === "eth_sendTransaction").length,
      };
    }));
    expect(result).toEqual({ needed: [true, false], approved: ["Counted", "Done"], included: ["Received", "Sent"], counted: ["Counted", "Done", null], prompts: 2 });
  });

  // spec/frontend/batchedDeposit.md, "A separate approval proceeds at canonical inclusion and never counts as funding"; spec/frontend/ownerVault.md, "Only a finalized matching result registers or counts, and a refusal or failed read keeps the saved request"
  it.each(editedCaps)("an approval sent with $edited settles only if it covers the deposit", async ({ token, spender, amount, settled }) => {
    const options = { atomic: false, send: "mine" as const, approved: false, edit: editedApproval(token, spender, amount) };
    const chain = fakeChain(options);
    const runtime = started();
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce(crypto.randomUUID(), chain.provider);
      const connection = yield* connected;
      const page = yield* ownerVaultPage(sessionSlots(), { creation: keys.creation, transfer: batchKey }, true);
      yield* page.follow(actor);
      yield* reviewTransfer(connection, tokenVault, "deposit", "2", "finalized");
      yield* page.review("Transfer", 0n, quietPool, unreadLocks, "");
      yield* page.submit("Transfer", (beforePrompt) => sendTransfer(connection, tokenVault, "deposit", "approve", "2", "finalized", beforePrompt));
      let error = "";
      const checkStep = (step: "approve" | "send") => (saved: Saved) => Effect.map(checkTransfer(connection, tokenVault, "deposit", step, 2_000_000n, saved.plan, saved.attempt.hash), (status): Answer => (status === "approvalConfirmed" ? "FinalRead" : status === "received" ? "IncludedRead" : "StillPending")).pipe(Effect.catch((refusal) => Effect.sync((): Answer => {
        error = refusal.message;
        return "Refused";
      })));
      const approved = yield* page.ask("Transfer", "OwnerCheck", checkStep("approve"));
      if (approved.transfer.phase !== "Done") return { approved: [approved.notice, approved.transfer.phase], error, included: null };
      options.approved = true;
      yield* reviewTransfer(connection, tokenVault, "deposit", "2", "finalized");
      yield* page.review("Transfer", 0n, quietPool, unreadLocks, "");
      yield* page.submit("Transfer", (beforePrompt) => sendTransfer(connection, tokenVault, "deposit", "send", "2", "finalized", beforePrompt));
      const included = yield* page.ask("Transfer", "OwnerCheck", checkStep("send"));
      return { approved: [approved.notice, approved.transfer.phase], error, included: [included.notice, included.transfer.phase] };
    }));
    expect({ ...result, deposits: chain.mined.slice(1).map((entry) => entry.input) }).toEqual(settled
      ? { approved: ["Counted", "Done"], error: "", included: ["Received", "Sent"], deposits: [depositCalldata(2_000_000n)] }
      : { approved: ["CheckFailed", "Sent"], error: mismatch, included: null, deposits: [] });
  });

  it("a wallet on another network switches, and a deposit whose allowance already covers the amount asks it for the deposit alone, with no approval", async () => {
    const chain = fakeChain({ atomic: true, send: "mine", approved: true, walletOn: 1 });
    const runtime = started();
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce("4d6e9f0a-1b2c-4d3e-9f5a-6b7c8d9e0f1a", chain.provider);
      const connection = yield* connected;
      const review = yield* reviewTransfer(connection, tokenVault, "deposit", "2", "finalized");
      const sent = yield* sendTransfer(connection, tokenVault, "deposit", "send", "2", "finalized", () => Effect.void);
      return { approvalNeeded: review.approvalNeeded, batch: review.batch, sent: sent === chain.mined[0]?.hash, calls: chain.mined.map((entry) => [entry.to, entry.input.slice(0, 10)]), batches: chain.seen.filter((method) => method === "wallet_sendCalls").length };
    }));
    expect(result).toEqual({ approvalNeeded: false, batch: false, sent: true, calls: [[tokenVault.vault, selector("deposit")]], batches: 0 });
  });

  // spec/frontend/batchedDeposit.md, "Capabilities that require a wallet upgrade use the separate-signature path"; spec/frontend/ownerVault.md, "A flow sends only after storage saves its attempt"
  it("signed-out visitor atomic batch saves under tab slot and re-checks capability", async () => {
    const options = { atomic: true, send: "mine" as const, approved: false, wallet: otherAccount.address };
    const chain = fakeChain(options);
    const deployment: FundingDeployment = { network: "base-mainnet", vault: tokenVault.vault, asset: tokenVault.asset, owner };
    const slots = fundingKeys("visitor-funding", deployment, "2026-11");
    const runtime = started();
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce("9d0e1f2a-3b4c-4d5e-8f6a-7b8c9d0e1f2a", chain.provider);
      const connection = yield* connected;
      const page = yield* ownerVaultPage(sessionSlots(), { creation: slots.creation, transfer: slots.transfer }, true);
      const by = actorOf(yield* page.reviewDeposit());
      const flow = yield* batchFlow(sessionSlots(), slots.batch);
      const reviewed = (amount: string) => Effect.flatMap(reviewTransfer(connection, tokenVault, "deposit", amount, "finalized"), (review) => flow.review(by, review));
      const atomic = yield* reviewed("2");
      options.approved = true;
      const covered = yield* reviewed("3");
      options.approved = false;
      const again = yield* reviewed("2");
      const sent = yield* flow.send(connection, tokenVault, "2", "finalized");
      return {
        by,
        reviews: [atomic, covered, again].map((state) => [state.phase, state.capability]),
        sent: [sent.phase, sent.owner, sent.requests],
        account: (JSON.parse(String(sessionStorage.getItem(slots.batch))) as { account?: number }).account,
        transfer: sessionStorage.getItem(slots.transfer),
      };
    }));
    const other = otherAccount.address.toLowerCase();
    expect({ ...result, approval: chain.mined[0]?.input, calls: chain.mined.map((entry) => [entry.from, entry.to, entry.input.slice(0, 10)]), batches: chain.seen.filter((method) => method === "wallet_sendCalls").length, transactions: chain.seen.filter((method) => method === "eth_sendTransaction").length }).toEqual({
      by: visitor,
      reviews: [["Offered", "AlreadyAtomic"], ["Separate", "NoCapability"], ["Offered", "AlreadyAtomic"]],
      sent: ["WalletReference", visitor, 1],
      account: 0,
      transfer: null,
      approval: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [tokenVault.vault as Hex, 2_000_000n] }),
      calls: [[other, tokenVault.asset, toFunctionSelector("approve(address,uint256)")], [other, tokenVault.vault, selector("deposit")]],
      batches: 1,
      transactions: 0,
    });
  });
});

// spec/frontend/provisionalVault.md, "Story: Retain an uncertain deposit through replacement and finality"; spec/frontend/provisionalVault.md, "Reviewed identity and current chain evidence govern the form"; spec/frontend/provisionalVault.md, "Only the owner opens the provisional token deposit prompt, after storage saves its attempt"; spec/frontend/provisionalVault.md, "Included deposits are received pending finality only when there is an exact deposit event"; spec/frontend/provisionalVault.md, "Only a finalized deposit in a registered vault is eligible for accounting"; spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission"
describe("Provisional deposit recovery", () => {
  it("provisional deposit reloads without re-prompt and counts at finality", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", approved: true });
    const runtime = started();
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce("9c1d4e5f-6a7b-4c8d-8e9f-1a2b3c4d5e6f", chain.provider);
      const connection = yield* connected;
      const creation = chain.mineCreation();
      const first = yield* provisionalVault(sessionSlots(), provisionalKey, tokenVault, owner, actor);
      yield* first.reviewCreation("OrdinaryEvmToken", true);
      const opened = yield* first.followCreation(connection, creation);
      const sent = yield* first.deposit(connection, "2");
      const storedPlan = (JSON.parse(String(sessionStorage.getItem(provisionalKey))) as { plan: string }).plan;
      const savedHash = (JSON.parse(storedPlan) as { hash?: string }).hash;
      const reloaded = yield* provisionalVault(sessionSlots(), provisionalKey, tokenVault, owner, actor);
      const resumed = yield* reloaded.machine.get();
      const again = yield* Effect.match(reloaded.deposit(connection, "2"), { onFailure: (error) => error._tag, onSuccess: ({ state }) => state.phase });
      yield* reloaded.followCreation(connection, creation);
      const received = (yield* reloaded.followSaved(connection)).state;
      chain.finalize();
      yield* reloaded.followCreation(connection, creation);
      const counted = (yield* reloaded.followSaved(connection)).state;
      return {
        form: opened.form,
        savedHash: savedHash === sent.hash,
        resumed: [resumed.phase, resumed.transaction],
        again,
        received: [received.phase, received.view, received.counted],
        counted: [counted.phase, counted.view, counted.registered, counted.counted],
        cleared: sessionStorage.getItem(provisionalKey),
        sends: chain.seen.filter((method) => method === "eth_sendTransaction").length,
      };
    }));
    expect(result).toEqual({
      form: "Provisional",
      savedHash: true,
      resumed: ["Submitted", 1],
      again: "DepositStopped",
      received: ["IncludedEvent", "Received", false],
      counted: ["Verified", "DepositVerified", true, true],
      cleared: null,
      sends: 1,
    });
  });

  const openedProvisional = (connection: Effect.Success<typeof connected>, creation: string) =>
    Effect.gen(function* () {
      const page = yield* provisionalVault(sessionSlots(), provisionalKey, tokenVault, owner, actor);
      yield* page.reviewCreation("OrdinaryEvmToken", true);
      yield* page.followCreation(connection, creation);
      return page;
    });

  it("non-batch token deposit approves first under provisional key before deposit", async () => {
    const options = { atomic: false, send: "mine" as const, approved: false };
    const chain = fakeChain(options);
    const savedAtPrompt: unknown[] = [];
    const provider = {
      request: (asked: Requested) => {
        if (asked.method === "eth_sendTransaction") savedAtPrompt.push(JSON.parse((JSON.parse(String(sessionStorage.getItem(provisionalKey))) as { plan: string }).plan));
        return chain.provider.request(asked);
      },
    };
    const runtime = started();
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce("0a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d", provider);
      const connection = yield* connected;
      const page = yield* openedProvisional(connection, chain.mineCreation());
      const approval = yield* page.deposit(connection, "2");
      const waiting = yield* Effect.match(page.deposit(connection, "2"), { onFailure: (error) => error._tag, onSuccess: ({ state }) => state.phase });
      const settled = (yield* page.followSaved(connection)).state;
      options.approved = true;
      const deposit = yield* page.deposit(connection, "2");
      return { steps: [approval.step, deposit.step], waiting, settled: [settled.approval, settled.phase], phase: deposit.state.phase };
    }));
    const [approve, deposited] = chain.mined.slice(1);
    expect({ ...result, savedAtPrompt, approval: approve?.input, targets: [approve?.to, deposited?.to], sends: chain.seen.filter((method) => method === "eth_sendTransaction").length }).toEqual({
      steps: ["approve", "send"],
      waiting: "DepositStopped",
      settled: ["ApprovalConfirmed", "NoDeposit"],
      phase: "Submitted",
      savedAtPrompt: [
        { kind: "evmDeposit", call: { kind: "evmCall", from: owner, chainId: quantity(BigInt(chainId)), to: tokenVault.asset, data: approve?.input, value: "0x0" }, hash: "" },
        { kind: "evmDeposit", call: { kind: "evmCall", from: owner, chainId: quantity(BigInt(chainId)), to: tokenVault.vault, data: deposited?.input, value: "0x0" }, hash: "" },
      ],
      approval: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [tokenVault.vault as Hex, 2_000_000n] }),
      targets: [tokenVault.asset, tokenVault.vault],
      sends: 2,
    });
  });

  // spec/frontend/provisionalVault.md, "Only the owner opens the provisional token deposit prompt, after storage saves its attempt"
  it.each(editedCaps)("a provisional approval sent with $edited settles only if it covers the deposit", async ({ token, spender, amount, settled }) => {
    const options = { atomic: false, send: "mine" as const, approved: false, edit: editedApproval(token, spender, amount) };
    const chain = fakeChain(options);
    const runtime = started();
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce(crypto.randomUUID(), chain.provider);
      const connection = yield* connected;
      const page = yield* openedProvisional(connection, chain.mineCreation());
      yield* page.deposit(connection, "2");
      const followed = yield* Effect.match(page.followSaved(connection), { onFailure: (error) => [error._tag, error.message], onSuccess: ({ state }) => [state.approval, state.phase] });
      options.approved = true;
      const deposit = yield* Effect.match(page.deposit(connection, "2"), { onFailure: (error) => [error._tag], onSuccess: ({ step, state }) => [step, state.phase] });
      return { followed, deposit };
    }));
    expect({ ...result, deposits: chain.mined.slice(2).map((entry) => entry.input) }).toEqual(settled
      ? { followed: ["ApprovalConfirmed", "NoDeposit"], deposit: ["send", "Submitted"], deposits: [depositCalldata(2_000_000n)] }
      : { followed: ["VaultActionRefused", mismatch], deposit: ["DepositStopped"], deposits: [] });
  });

  // spec/frontend/batchedDeposit.md, "Wallet references identify later lookups and uncertainty preserves the intent"
  it("atomic provisional deposit resumes on reload and counts at finality", async () => {
    const chain = fakeChain({ atomic: true, send: "mine" });
    const runtime = started();
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce("1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e", chain.provider);
      const connection = yield* connected;
      const creation = chain.mineCreation();
      const first = yield* openedProvisional(connection, creation);
      const sent = yield* first.deposit(connection, "2");
      const reloaded = yield* provisionalVault(sessionSlots(), provisionalKey, tokenVault, owner, actor);
      const resumed = yield* reloaded.machine.get();
      const again = yield* Effect.match(reloaded.deposit(connection, "2"), { onFailure: (error) => error._tag, onSuccess: ({ state }) => state.phase });
      yield* reloaded.followCreation(connection, creation);
      const received = (yield* reloaded.followSaved(connection)).state;
      chain.finalize();
      yield* reloaded.followCreation(connection, creation);
      const counted = (yield* reloaded.followSaved(connection)).state;
      return {
        step: sent.step,
        resumed: [resumed.phase, resumed.batched],
        again,
        received: [received.phase, received.view, received.counted],
        counted: [counted.phase, counted.view, counted.registered, counted.counted],
        cleared: sessionStorage.getItem(provisionalKey),
      };
    }));
    expect({ ...result, calls: chain.mined.slice(1).map((entry) => [entry.to, entry.input.slice(0, 10)]), batches: chain.seen.filter((method) => method === "wallet_sendCalls").length, sends: chain.seen.filter((method) => method === "eth_sendTransaction").length }).toEqual({
      step: "batch",
      resumed: ["Submitted", true],
      again: "DepositStopped",
      received: ["IncludedEvent", "Received", false],
      counted: ["Verified", "DepositVerified", true, true],
      cleared: null,
      calls: [[tokenVault.asset, toFunctionSelector("approve(address,uint256)")], [tokenVault.vault, selector("deposit")]],
      batches: 1,
      sends: 0,
    });
  });

  it("an unclear wallet answer keeps the unsent provisional request, and after a reload the owner's clear removes it so the deposit is reviewed again", async () => {
    const chain = fakeChain({ atomic: false, send: "unclear", approved: true });
    const runtime = started();
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce("2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f", chain.provider);
      const connection = yield* connected;
      const creation = chain.mineCreation();
      const first = yield* openedProvisional(connection, creation);
      const unclear = yield* Effect.match(first.deposit(connection, "2"), { onFailure: (error) => error.message, onSuccess: () => "sent" });
      const kept = sessionStorage.getItem(provisionalKey) !== null;
      const reloaded = yield* openedProvisional(connection, creation);
      const restored = (yield* reloaded.machine.get()).phase;
      const cleared = yield* reloaded.clearUnsent(connection);
      return { unclear, kept, restored, cleared: [cleared.phase, cleared.form], saved: yield* reloaded.saved(), after: sessionStorage.getItem(provisionalKey) };
    }));
    expect({ ...result, sends: chain.seen.filter((method) => method === "eth_sendTransaction").length }).toEqual({
      unclear: provisionalMessages.unclear,
      kept: true,
      restored: "Prompt",
      cleared: ["NoDeposit", "Provisional"],
      saved: undefined,
      after: null,
      sends: 1,
    });
  });

  // spec/frontend/ownerVault.md, "A wallet reply settles only its own attempt; an unclear one waits for the owner"
  it("sent provisional deposit moves to registered vault slot on page load", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", approved: true });
    const runtime = started();
    const sent = await runtime.runPromise(Effect.gen(function* () {
      announce("3d4e5f6a-7b8c-4d9e-8f0a-2b3c4d5e6f7a", chain.provider);
      const connection = yield* connected;
      const page = yield* openedProvisional(connection, chain.mineCreation());
      return yield* page.deposit(connection, "2");
    }));
    const deployment: FundingDeployment = { network: "base-mainnet", vault: tokenVault.vault, asset: tokenVault.asset, owner };
    const project: FundingProject = { id: "handed-over", slug: "handed-over", reward: { kind: "monthly-pool", monthlyCapMinor: "250000000" }, escrow: { chain: "base", deployments: [deployment] } };
    const registered = ManagedRuntime.make(vaultServices(project, deployment, "2026-11"));
    cleanups.push(() => void registered.dispose());
    const moved = await registered.runPromise(Effect.gen(function* () {
      const followed = yield* followVault(actor);
      return { phase: followed.transfer.phase, hash: followed.transfer.slot.hash, label: yield* savedAction(), held: savedRequestHeld(project, deployment, "2026-11", actor), others: savedRequestHeld(project, deployment, "2026-11", actor + 1), signedOut: savedRequestHeld(project, deployment, "2026-11", 0) };
    }));
    expect({ ...moved, account: (JSON.parse(String(sessionStorage.getItem(batchKey))) as { account?: number }).account, provisional: sessionStorage.getItem(provisionalKey), sends: chain.seen.filter((method) => method === "eth_sendTransaction").length }).toEqual({
      phase: "Sent",
      hash: sent.hash,
      label: "Deposit",
      held: true,
      others: false,
      signedOut: false,
      account: actor,
      provisional: null,
      sends: 1,
    });
  });
});

const nowSeconds = () => Math.floor(Date.now() / 1000);
const current = Number(periodContaining(nowSeconds()));
const ether = 10n ** 18n;
const otherAccount = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");

function asPeriod(value: number): Period {
  if (!isPeriod(value)) throw new Error(`not a period ${value}`);
  return value;
}

function rowOf(vault: { readonly network: string; readonly vault: string }, pledges: Pledges | undefined, free: bigint): FundingVault {
  if (pledges === undefined) return { network: vault.network, vault: vault.vault, freeBalance: free, openPledgedGross: null, pledges: [] };
  const open = [...pledges].filter(([, pledge]) => pledge.open);
  return { network: vault.network, vault: vault.vault, freeBalance: free, openPledgedGross: open.reduce((sum, [, pledge]) => sum + pledge.amount, 0n), pledges: open.map(([period, pledge]) => ({ period: asPeriod(period), amount: pledge.amount, open: true })) };
}

function cardRuntime(terms: Parameters<typeof lockDesk>[0], fetch: typeof globalThis.fetch = globalThis.fetch) {
  const runtime = ManagedRuntime.make(Layer.mergeAll(walletChoiceServices, webCrypto, FetchHttpClient.layer, Layer.succeed(FetchHttpClient.Fetch, fetch), lockDesk(terms)));
  cleanups.push(() => void runtime.dispose());
  return runtime;
}

const cardState = Effect.flatMap(lockMachine(), (lock) => lock.get());
const evmCard = Effect.map(connected, (evm): LockConnection => ({ family: "evm", address: evm.address, evm }));
const tagOf = <A, E extends { readonly _tag: string }, R>(work: Effect.Effect<A, E, R>) => Effect.match(work, { onFailure: (error) => error._tag, onSuccess: () => "done" });

const solanaKey = async () => {
  const keys = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", keys.publicKey));
  return { address: base58Encode(raw), raw, sign: async (message: Uint8Array) => new Uint8Array(await crypto.subtle.sign("Ed25519", keys.privateKey, Uint8Array.from(message))) };
};

async function solanaSigner(name: string, chain: "solana:devnet") {
  const wallet = await solanaKey();
  const account: WalletAccount = { address: wallet.address, publicKey: wallet.raw, chains: [chain], features: ["solana:signAndSendTransaction", "solana:signMessage"] };
  const signed: Uint8Array[] = [];
  const solanaWallet = {
    version: "1.0.0",
    name: name,
    icon: "data:image/svg+xml,<svg/>",
    chains: [chain],
    accounts: [account],
    features: {
      "standard:connect": { version: "1.0.0", connect: () => Promise.resolve({ accounts: [account] }) },
      "solana:signMessage": { version: "1.0.0", signMessage: async ({ message }: { message: Uint8Array }) => [{ signedMessage: message, signature: await wallet.sign(message) }] },
      "solana:signAndSendTransaction": {
        version: "1.0.0",
        supportedTransactionVersions: ["legacy"],
        signAndSendTransaction: async ({ transaction }: { transaction: Uint8Array }) => {
          signed.push(transaction);
          return [{ signature: await wallet.sign(transaction.slice(65)) }];
        },
      },
    },
  } as unknown as Wallet;
  return { wallet, solanaWallet, signed };
}

function unsignedWire(bytes: Uint8Array) {
  const unsigned = new Uint8Array(65 + bytes.length);
  unsigned[0] = 1;
  unsigned.set(bytes, 65);
  return unsigned;
}

// spec/frontend/monthLock.md, "Story: Lock months from the owner's wallet"; spec/frontend/monthLock.md, "The card appears only once the finalized read shows pledge support"; spec/frontend/monthLock.md, "A review runs the lock refusals against the card's own read, and only the owner's accepted review can be sent"; spec/frontend/monthLock.md, "A lapsed month stays locked until any connected wallet sends its release"; spec/frontend/monthLock.md, "A declined or unclear wallet request sends nothing new, and a sent one is checked every five seconds at most 720 times"; spec/frontend/monthLock.md, "A failed transaction locks or releases nothing, an included lock waits for the finalized read before the card shows it, and an included release lowers the shown total at once"; spec/frontend/vaultLocks.md, "A lock covers its count of months from the vault's current month, and an unreserved month is releasable from 00:00 UTC on the 4th of the second month after it"
describe("Month locks", () => {
  it("unsupported vault hides card and owner locks three months until finalized", async () => {
    const pledges: Pledges = new Map();
    const chain = fakeChain({ atomic: false, send: "mine", pledges, current });
    const unsupported = cardRuntime({ owner, evm: nativeVault, solana: undefined });
    const hidden = await unsupported.runPromise(readCard(rowOf(nativeVault, undefined, 10n * ether), 10n * ether, nowSeconds()));
    const runtime = cardRuntime({ owner, evm: nativeVault, solana: undefined });
    let reloads = 0;
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce("1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", chain.provider);
      const connection = yield* evmCard;
      const shown = yield* readCard(rowOf(nativeVault, pledges, 10n * ether), 10n * ether, nowSeconds());
      yield* connectCard(connection);
      const review = yield* reviewCard(connection, 3, "2", "", ether);
      const sent = yield* sendCard(connection);
      yield* watchCard(connection, Effect.sync(() => { reloads += 1; }));
      const included = yield* cardState;
      const beforeRead = [included.phase, included.shownLocked];
      const after = yield* readCard(rowOf(nativeVault, pledges, 4n * ether), 4n * ether, nowSeconds());
      return { shown: shown.phase, months: review.periods, sent: sent.rose ? sent.message : sent.value.phase, beforeRead, after: [after.phase, after.notice, after.shownLocked] };
    }));
    expect({ hidden: hidden.phase, ...result, reloads, calls: chain.mined.map((entry) => entry.input), sends: chain.seen.filter((method) => method === "eth_sendTransaction").length }).toEqual({
      hidden: "LockHidden",
      shown: "LockIdle",
      months: [current, monthAfter(current, 1), monthAfter(current, 2)],
      sent: "LockChecking",
      beforeRead: ["LockIncluded", toAmount(0n)],
      after: ["LockIdle", "LockedNotice", toAmount(6n * ether)],
      reloads: 1,
      calls: [pledgeMonthsCalldata(current, 3, 2n * ether)],
      sends: 1,
    });
  }, 20_000);

  // spec/frontend/vaultLocks.md, "A lock review refuses a count other than 1, 3, 6 or 12, another wallet, an amount below the monthly amount, a lowered month, short free funds and an unbatchable deposit, in that order"; spec/settlement/monthPledges.md, "A lock covers 1, 3, 6 or 12 months from the current UTC month at one positive amount"
  it("invalid count, low amount, lowered month, short funds, and unbatchable deposit refused in order", async () => {
    const pledges: Pledges = new Map([[current, { amount: 3n * ether, open: true }]]);
    const chain = fakeChain({ atomic: false, send: "mine", pledges, current });
    const runtime = cardRuntime({ owner, evm: nativeVault, solana: undefined });
    const refusals = await runtime.runPromise(Effect.gen(function* () {
      announce("2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", chain.provider);
      const connection = yield* evmCard;
      yield* readCard(rowOf(nativeVault, pledges, 10n * ether), 10n * ether, nowSeconds());
      yield* connectCard(connection);
      const seen: string[] = [];
      for (const [count, amount, deposit] of [[2, "4", ""], [1, "0.5", ""], [1, "2", ""], [6, "4", ""], [1, "4", "1"]] as const) {
        yield* reviewCard(connection, count, amount, deposit, ether);
        seen.push((yield* cardState).refusal);
      }
      return seen;
    }));
    expect({ refusals, sends: chain.seen.filter((method) => method === "eth_sendTransaction" || method === "wallet_sendCalls").length }).toEqual({
      refusals: ["LockCountRefused", "BelowMonthlyAmount", "LowersLockedMonth", "FreeFundsShort", "DepositNotBatched"],
      sends: 0,
    });
  });

  const batched = async (lockBatch: LockBatchReport, failReceipts = false) => {
    const pledges: Pledges = new Map();
    const chain = fakeChain({ atomic: true, send: "mine", pledges, current, lockBatch, failReceipts });
    const runtime = cardRuntime({ owner, evm: tokenVault, solana: undefined });
    let reloads = 0;
    const journey = Effect.gen(function* () {
      announce("4d5e6f7a-8b9c-4dae-8f01-3b4c5d6e7f8a", chain.provider);
      const connection = yield* evmCard;
      yield* readCard(rowOf(tokenVault, pledges, 10_000_000n), 10_000_000n, nowSeconds());
      yield* connectCard(connection);
      const review = yield* reviewCard(connection, 1, "2", "3", 1_000_000n);
      yield* sendCard(connection);
      const lock = yield* lockMachine();
      const watcher = yield* Effect.forkChild(watchCard(connection, Effect.sync(() => { reloads += 1; })), { startImmediately: true });
      const nextCheck = (checks: number) => Effect.gen(function* () {
        yield* TestClock.adjust("5 seconds");
        return Option.getOrThrow(yield* Stream.runHead(Stream.filter(lock.changes, (state) => state.checks === checks)));
      });
      let partial;
      if (lockBatch === "multiple" && !failReceipts) {
        const deposit = chain.mined.find((entry) => entry.input.startsWith(selector("deposit")));
        if (deposit === undefined) throw new Error("Missing deposit transaction in the batch fixture.");
        chain.finalize(deposit.block);
        partial = (yield* nextCheck(1)).phase;
      }
      let state = yield* cardState;
      if (state.phase === "LockChecking") {
        chain.finalize();
        state = yield* nextCheck(state.checks + 1);
      }
      if (state.phase === "LockChecking") yield* Fiber.interrupt(watcher);
      else yield* Fiber.join(watcher);
      return { deposit: review.depositGross, partial, phase: state.phase, notice: state.notice, withDeposit: sendsDeposit(state), last: chain.mined.at(-1)?.input };
    });
    const result = await runtime.runPromise(Effect.provide(journey, TestClock.layer()));
    return { ...result, reloads, locked: [...pledges.values()], batches: chain.seen.filter((method) => method === "wallet_sendCalls").length, transactions: chain.seen.filter((method) => method === "eth_sendTransaction").length };
  };

  it(`a deposit and lock use one request and the lock waits for both finalized receipts (spec/frontend/batchedDeposit.md, "Included or missing-event evidence leaves verification pending")`, async () => {
    expect(await batched("multiple")).toMatchObject({
      deposit: 3_000_000n,
      partial: "LockChecking",
      phase: "LockIncluded",
      last: pledgeMonthsCalldata(current, 1, 2_000_000n),
      reloads: 1,
      locked: [{ amount: 2_000_000n, open: true }],
      batches: 1,
      transactions: 0,
    });
  });

  it("a lock batch verifies finalized receipts ordered within one block with a padded report chain ID", async () => {
    expect(await batched("sameBlock")).toMatchObject({ phase: "LockIncluded", reloads: 1, locked: [{ amount: 2_000_000n, open: true }], batches: 1, transactions: 0 });
  });

  it("a legacy singleton lock batch still completes when the pre-prompt chain head is unavailable", async () => {
    expect(await batched("legacySingleton")).toMatchObject({ phase: "LockIncluded", reloads: 1, locked: [{ amount: 2_000_000n, open: true }], batches: 1, transactions: 0 });
  });

  it("a modern singleton lock batch verifies its bound finalized receipt", async () => {
    expect(await batched("modernSingleton")).toMatchObject({ phase: "LockIncluded", reloads: 1, locked: [{ amount: 2_000_000n, open: true }], batches: 1, transactions: 0 });
  });

  it("a fully reverted atomic lock batch locks nothing", async () => {
    expect(await batched("multiple", true)).toMatchObject({ phase: "LockIdle", notice: "LockFailedNotice", withDeposit: true, reloads: 0, locked: [], batches: 1, transactions: 0 });
  });

  it("a reverted atomic lock batch with different deposit calldata stays pending", async () => {
    expect(await batched("wrongDeposit", true)).toMatchObject({ phase: "LockChecking", reloads: 0, locked: [], batches: 1, transactions: 0 });
  });

  it.each([
    "conflictingHead", "duplicate", "reversedIndex", "stale", "wrongChain", "wrongReference", "wrongDeposit", "wrongPledge", "wrongMembership",
    "wrongSingletonChain", "nonAtomicSingleton", "notSentWithReceipt", "notSentWithMalformedReceipt", "malformedPledgeBlock",
  ] as const)("a lock batch with %s evidence stays pending", async (shape) => {
    expect(await batched(shape)).toMatchObject({ phase: "LockChecking", reloads: 0, batches: 1, transactions: 0 });
  });

  it("a lapsed month is released with expirePledge by a connected wallet that is not the owner's, whose own lock review is refused", async () => {
    const lapsed = monthAfter(current, -3);
    const pledges: Pledges = new Map([[lapsed, { amount: ether, open: true }]]);
    const other = otherAccount.address.toLowerCase();
    const chain = fakeChain({ atomic: false, send: "mine", pledges, current, wallet: otherAccount.address });
    const runtime = cardRuntime({ owner, evm: nativeVault, solana: undefined });
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce("4d5e6f7a-8b9c-4d0e-9f1a-3b4c5d6e7f8a", chain.provider);
      const connection = yield* evmCard;
      yield* readCard(rowOf(nativeVault, pledges, 10n * ether), 10n * ether, nowSeconds());
      yield* connectCard(connection);
      yield* reviewCard(connection, 1, "1", "", ether);
      const refused = (yield* cardState).refusal;
      yield* releaseCard(connection, lapsed, ether);
      yield* watchCard(connection, Effect.void);
      const state = yield* cardState;
      return { refused, kind: state.kind, notice: state.notice };
    }));
    expect({ ...result, mined: chain.mined.map((entry) => [entry.from, entry.input]), open: pledges.get(lapsed)?.open }).toEqual({
      refused: "NotVaultOwner",
      kind: "ReleasingMonth",
      notice: "ReleasedNotice",
      mined: [[other, expirePledgeCalldata(lapsed)]],
      open: false,
    });
  }, 20_000);

  // spec/frontend/ownerVault.md, "A deposit asks the wallet only while the vault holds no more than its review showed"
  it("a deposit sent with a lock is not sent when the vault received money after its review", async () => {
    const chain = fakeChain({ atomic: true, send: "mine", pledges: new Map(), current, free: 10_000_000n });
    const runtime = cardRuntime({ owner, evm: tokenVault, solana: undefined });
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce(crypto.randomUUID(), chain.provider);
      const connection = yield* evmCard;
      yield* readCard(rowOf(tokenVault, new Map(), 10_000_000n), 10_000_000n, nowSeconds());
      yield* connectCard(connection);
      yield* reviewCard(connection, 1, "2", "3", 1_000_000n);
      chain.receive(5_000_000n);
      return yield* sendCard(connection);
    }));
    expect([result, chain.seen.includes("wallet_sendCalls")]).toEqual([{ rose: true, message: "The vault received 5 USDC since you opened this. Check the amount again.", arriving: false }, false]);
  });

  // spec/frontend/ownerVault.md, "A deposit asks the wallet only while the vault holds no more than its review showed"
  it.each([{ when: "review" }, { when: "send" }])("a deposit sent with a lock waits for one that is not final yet (%o)", async ({ when }) => {
    const chain = fakeChain({ atomic: true, send: "mine", pledges: new Map(), current, free: 10_000_000n });
    const runtime = cardRuntime({ owner, evm: tokenVault, solana: undefined });
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce(crypto.randomUUID(), chain.provider);
      const connection = yield* evmCard;
      yield* readCard(rowOf(tokenVault, new Map(), 10_000_000n), 10_000_000n, nowSeconds());
      yield* connectCard(connection);
      if (when === "review") chain.arrive(5_000_000n);
      const reviewed = yield* guardedSend(reviewCard(connection, 1, "2", "3", 1_000_000n));
      if (reviewed.rose) return reviewed;
      chain.arrive(5_000_000n);
      return yield* sendCard(connection);
    }));
    expect([result, chain.seen.includes("wallet_sendCalls")]).toEqual([{ rose: true, message: "A deposit of 5 USDC has arrived and is waiting to be final. Nothing needs to be sent now. Come back in a little while.", arriving: true }, false]);
  });

  it("Solana lock review rebuilds prepared message and refuses mismatched transaction", async () => {
    const [{ wallet, solanaWallet, signed }, program, project] = await Promise.all([solanaSigner("Lock Solana", "solana:devnet"), solanaKey(), solanaKey()]);
    const blockhash = base58Encode(new Uint8Array(32).fill(9));
    const periods = [current, monthAfter(current, 1), monthAfter(current, 2)];
    const built = pledgeMonthInstructions({ program: program.address as never, project: project.address as never, owner: wallet.address as never, periods, amount: 2_000_000n });
    if (built.kind !== "built") throw new Error("pledge instructions refused");
    const compiled = compileLegacy({ payer: wallet.address as never, blockhash: blockhash as never, instructions: built.value });
    if (compiled.kind !== "compiled") throw new Error("message refused");
    const unsigned = unsignedWire(compiled.bytes);
    cleanups.push(getWallets().register(solanaWallet));
    const run = async (wire: Uint8Array) => {
      const steps: string[] = [];
      const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const { step } = await new Request(input, init).json() as { readonly step: string };
        steps.push(step);
        const answer = step === "check"
          ? { status: "finalized" }
          : { plan: { wallet: wallet.address, periods, requested: periods, amountMinor: "2000000", decimals: 6, current: periods.map((period) => ({ period, amountMinor: "0", open: false })), transaction: { blockhash, lastValidBlockHeight: 100, transaction: base64Encode(wire), networkFeeLamports: "5000" } } };
        return new Response(JSON.stringify(answer), { status: 200, headers: { "content-type": "application/json" } });
      };
      const solana = { projectId: "slop", network: "solana-devnet", vault: project.address, terms: { program: program.address, project: project.address, owner: wallet.address, mint: null, tokenProgram: null } };
      const runtime = cardRuntime({ owner: wallet.address, evm: undefined, solana }, fetch);
      const outcome = await runtime.runPromise(Effect.gen(function* () {
        const choice = yield* WalletChoice;
        const id = (yield* choice.current()).find((offer) => offer.name === "Lock Solana")?.id ?? 0;
        const solanaConnection = yield* connectSolana(id);
        const connection: LockConnection = { family: "solana", address: solanaConnection.address, solana: solanaConnection };
        yield* readCard({ network: "solana-devnet", vault: project.address, freeBalance: 10_000_000n, openPledgedGross: 0n, pledges: [] }, 10_000_000n, nowSeconds());
        yield* connectCard(connection);
        const reviewed = yield* tagOf(reviewCard(connection, 3, "2", "", 1_000_000n));
        if (reviewed !== "done") return { reviewed, phase: (yield* cardState).phase };
        yield* sendCard(connection);
        yield* watchCard(connection, Effect.void);
        return { reviewed, phase: (yield* cardState).phase };
      }));
      return { ...outcome, steps };
    };
    const altered = Uint8Array.from(unsigned);
    altered[altered.length - 1] = (altered[altered.length - 1] ?? 0) ^ 1;
    const honest = await run(unsigned);
    const sentWires = signed.length;
    const changed = await run(altered);
    expect({ honest, sentWires, changed, signedAfter: signed.length, sameWire: signed[0]?.every((byte, index) => byte === unsigned[index]) }).toEqual({
      honest: { reviewed: "done", phase: "LockIncluded", steps: ["review", "check"] },
      sentWires: 1,
      changed: { reviewed: "MonthLockRefused", phase: "LockIdle", steps: ["review"] },
      signedAfter: 1,
      sameWire: true,
    });
  }, 20_000);
});

// spec/frontend/vaultLocks.md, "Story: Withdraw only funds the month's promise or locks leave free"; spec/frontend/vaultLocks.md, "A vault with month locks refuses a withdrawal into its locked funds before the wallet is asked, and Slop's own guard covers what no lock does"; spec/frontend/ownerVault.md, "A withdrawal that would break the month's promise is refused on Slop's pages"; spec/frontend/projections.md, "Slop's pages refuse a withdrawal below the promised amount"; spec/settlement/monthPledges.md, "A withdrawal review refuses to take funds the open pledges hold"
describe("Withdrawal guards", () => {
  it("upgraded vault allows free withdrawal, refuses locked funds, skips promise guard", async () => {
    const promisePool: PoolFacts = { ...quietPool, monthlyPool: true, amount: toAmount(1000n), freeNow: toAmount(700n) };
    const locks = { cachedSupport: true, walletRead: true, freeKnown: true, free: toAmount(700n), locked: toAmount(500n) };
    const runtime = started();
    const result = await runtime.runPromise(Effect.gen(function* () {
      const page = yield* ownerVaultPage(sessionSlots(), keys, true);
      yield* page.follow(actor);
      const allowed = yield* page.review("Transfer", 200n, promisePool, locks, "");
      const refused = yield* Effect.match(page.review("Transfer", 201n, promisePool, locks, ""), { onFailure: (error) => error.message, onSuccess: (state) => state.notice });
      return { allowed: [allowed.notice, allowed.transfer.phase], refused, saved: sessionStorage.getItem(keys.transfer) };
    }));
    expect(result).toEqual({ allowed: ["Quiet", "Reviewed"], refused: lockedFundsText, saved: null });
  });

  it("two vaults check per-vault free balance and skip guard when balance unread", async () => {
    const pool: PoolFacts = { ...quietPool, monthlyPool: true, amount: toAmount(1000n), freeNow: toAmount(5000n) };
    const reviewed = { cachedSupport: false, walletRead: false, freeKnown: true, free: toAmount(1100n), locked: toAmount(0n) };
    const runtime = started();
    const result = await runtime.runPromise(Effect.gen(function* () {
      const page = yield* ownerVaultPage(sessionSlots(), keys, true);
      yield* page.follow(actor);
      const shown = "promise";
      const refused = yield* Effect.match(page.review("Transfer", 200n, pool, reviewed, shown), { onFailure: (error) => [error._tag, error.notice, error.message === shown], onSuccess: (state) => [state.notice] });
      const phase = (yield* page.machine.get()).transfer.phase;
      const above = yield* page.review("Transfer", 100n, pool, reviewed, shown);
      const other = yield* ownerVaultPage(sessionSlots(), keys, true);
      yield* other.follow(actor);
      const unread = yield* other.review("Transfer", 5000n, pool, { ...reviewed, freeKnown: false }, shown);
      return { refused, phase, above: above.transfer.phase, unread: unread.transfer.phase, saved: sessionStorage.getItem(keys.transfer) };
    }));
    expect(result).toEqual({ refused: ["VaultRefused", "WithdrawalRefused", true], phase: "Idle", above: "Reviewed", unread: "Reviewed", saved: null });
  });
});

// spec/frontend/ownerVault.md, "Story: Check registration and transfers automatically without retiring the owner"; spec/frontend/ownerVault.md, "A timer asks only for a wallet-returned hash the owner is not editing"; spec/frontend/ownerVault.md, "Only a finalized matching result registers or counts, and a refusal or failed read keeps the saved request"
describe("Automatic registration and transfer checks", () => {
  it("in a hidden tab a saved transfer is not checked automatically and spends none of its automatic asks", async () => {
    const chain = fakeChain({ atomic: false, send: "mine" });
    const runtime = started();
    let asks = 0;
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce("5e6f7a8b-9c0d-4e1f-8a2b-4c5d6e7f8a9b", chain.provider);
      const connection = yield* connected;
      const page = yield* ownerVaultPage(sessionSlots(), keys, true);
      yield* page.follow(actor);
      yield* page.review("Transfer", 0n, quietPool, unreadLocks, "");
      yield* page.submit("Transfer", (beforePrompt) => sendTransfer(connection, nativeVault, "deposit", "send", "5", "finalized", beforePrompt));
      yield* page.tabHidden(true);
      const waited = yield* Effect.timeoutOption(page.autoCheck("Transfer", () => 5, () => Effect.sync((): Answer => { asks += 1; return "StillPending"; })), "200 millis");
      const state = yield* page.machine.get();
      return { waited: Option.isNone(waited), phase: state.transfer.phase, autoAsks: state.transfer.autoAsks, hiddenAsks: state.transfer.hiddenAsks, kept: sessionStorage.getItem(keys.transfer) !== null };
    }));
    expect({ ...result, asks }).toEqual({ waited: true, phase: "Sent", autoAsks: 0, hiddenAsks: 0, kept: true, asks: 0 });
  });

  it("a saved deposit keeps being checked after failed reads and stops only at 240 asks or at a final answer", async () => {
    const chain = fakeChain({ atomic: false, send: "mine" });
    const runtime = started();
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce("3c4d5e6f-7a8b-4c9d-8e0f-2a3b4c5d6e7f", chain.provider);
      const connection = yield* connected;
      const sentPage = Effect.gen(function* () {
        sessionStorage.clear();
        const page = yield* ownerVaultPage(sessionSlots(), keys, true);
        yield* page.follow(actor);
        yield* page.review("Transfer", 0n, quietPool, unreadLocks, "");
        yield* page.submit("Transfer", (beforePrompt) => sendTransfer(connection, nativeVault, "deposit", "send", "5", "finalized", beforePrompt));
        return page;
      });
      let asks = 0;
      const failing = yield* sentPage;
      const limited = yield* failing.autoCheck("Transfer", () => 0, () => Effect.sync((): Answer => (++asks <= 3 ? "ReadFailed" : "StillPending")));
      const limitedAsks = asks;
      asks = 0;
      const answered = yield* sentPage;
      const final = yield* answered.autoCheck("Transfer", () => 0, () => Effect.sync((): Answer => (++asks <= 3 ? "Refused" : "FinalRead")));
      return {
        limited: [limitedAsks, limited.transfer.phase, limited.transfer.autoAsks, limited.transfer.stopped, limited.notice],
        final: [asks, final.transfer.phase, final.notice],
      };
    }));
    expect(result).toEqual({ limited: [240, "Sent", 240, false, "Quiet"], final: [4, "Done", "Counted"] });
  });

  it("a saved creation stops being checked after three failed checks in a row and keeps its saved request", async () => {
    const runtime = started();
    let asks = 0;
    const result = await runtime.runPromise(Effect.gen(function* () {
      const page = yield* ownerVaultPage(sessionSlots(), keys, false);
      yield* page.follow(actor);
      yield* page.review("Creation", 0n, quietPool, unreadLocks, "");
      const plan = { kind: "evmCall" as const, from: owner, chainId: quantity(BigInt(chainId)), to: factory, data: "0x", value: "0x0" };
      yield* page.submit("Creation", (beforePrompt) => Effect.as(beforePrompt(plan), hash("c")));
      const stopped = yield* page.autoCheck("Creation", () => 0, () => Effect.sync((): Answer => { asks += 1; return "Refused"; }));
      return { phase: stopped.creation.phase, stopped: stopped.creation.stopped, refusals: stopped.creation.refusals, notice: stopped.notice, kept: sessionStorage.getItem(keys.creation) !== null };
    }));
    expect({ ...result, asks }).toEqual({ phase: "Sent", stopped: true, refusals: 3, notice: "CheckFailed", kept: true, asks: 3 });
  });
});

// spec/frontend/ownerMonthly.md, "Only a current manager edits, and the editor closes at the cutoff"; spec/settlement/monthly.md, "The reviewed ASI closeout proposes its month from the cutoff with its fixed pool and no change"
describe("ASI November closeout", () => {
  it("November closeout stops other projects at October and freezes fixed allocations", async () => {
    const monthPath = "/api/v1/payments/projects/asi/monthly/2026-11";
    const allocation = { githubUserId: "1", login: "fixture-contributor", grossBase: "150000000", proposedGrossBase: "150000000", sourceDigest: "c".repeat(64) };
    const view = {
      projectId: "asi",
      period: "2026-11",
      manifestSha256: "a".repeat(64),
      automatic: false,
      canManage: true,
      cutoffAt: "2026-12-04T00:00:00.000Z",
      deployment: null,
      asset: { network: "robinhood-mainnet", assetAddress: `0x${"1".repeat(40)}`, assetDecimals: 6, symbol: "USDG" },
      proposal: { earlyCloseAt: "2026-11-19T00:00:00.000Z", capBase: "150000000", allocationSequence: 0, allocations: [allocation], latestCutAt: null },
      run: null,
    };
    const run = { trigger: "owner", frozenAt: "2026-11-19T12:00:00.000Z", snapshotSha256: "d".repeat(64), totalGrossBase: "150000000", network: "robinhood-mainnet", vault: `0x${"2".repeat(40)}`, funded: true, awards: [{ githubUserId: "1", login: "fixture-contributor", grossBase: "150000000", feeBase: "1500000", netBase: "148500000", state: "awaiting-reservation" }] };
    const asked: Array<readonly [string, string, unknown]> = [];
    const fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(input instanceof Request ? input.url : String(input), location.origin).pathname;
      const method = init?.method ?? "GET";
      const body = init?.body;
      const text = typeof body === "string" ? body : body instanceof Uint8Array ? new TextDecoder().decode(body) : "";
      asked.push([method, path, text === "" ? null : JSON.parse(text)]);
      const answer = path === `${monthPath}/finalize` ? { ...view, run } : view;
      return Promise.resolve(new Response(JSON.stringify(answer), { status: 200, headers: { "content-type": "application/json" } }));
    };
    const runtime = ManagedRuntime.make(Layer.mergeAll(webCrypto, FetchHttpClient.layer, Layer.succeed(FetchHttpClient.Fetch, fetch)));
    cleanups.push(() => void runtime.dispose());
    const viewedAt = Date.parse("2026-11-22T00:00:00.000Z");
    const result = await runtime.runPromise(Effect.gen(function* () {
      const page = yield* ownerMonthlyPage(sessionSlots(), { commitment: "slop:award-commitment:v2:asi:2026-11", setting: "slop:vault-monthly:v1:robinhood-mainnet:asi", release: "slop:monthly-release:v1:asi:2026-11" }, "asi", "2026-11");
      yield* page.follow(actor, "123", true);
      const read = yield* page.readMonth();
      const edit = yield* tagOf(page.editDraft(false, ""));
      const save = yield* tagOf(page.save("1", "100000000", ""));
      const done = yield* page.finalize();
      return { fixed: read.state.month.fixed, editor: editorOpen(read.state), edit, save, frozen: (yield* page.machine.get()).month.frozen, final: "view" in done && done.view !== undefined ? done.view.run?.awards.map((award) => award.netBase) : undefined };
    }));
    expect({ ...result, closeout: monthBounds("asi", [], viewedAt), other: monthBounds("slop", [], viewedAt).last, asked }).toEqual({
      fixed: true,
      editor: false,
      edit: "MonthlyRefused",
      save: "MonthlyRefused",
      frozen: true,
      final: ["148500000"],
      closeout: { first: "2026-11", last: "2026-11", start: "2026-11" },
      other: "2026-10",
      asked: [["GET", monthPath, null], ["POST", `${monthPath}/finalize`, { expectedSequence: 0 }]],
    });
  });
});

// spec/frontend/ownerMonthly.md, "Only a current manager edits, and the editor closes at the cutoff"
describe("Monthly award navigation", () => {
  it("keeps Eliza October reachable in December", async () => {
    const december = Date.parse("2026-12-01T00:00:00.000Z");
    const octoberEntry = [{ cycleId: "2026-10", monthlyCapMinor: "0" }];
    const project: FundingProject = { ...lockProject, id: "eliza", slug: "eliza", reward: { ...lockProject.reward, cycleCaps: octoberEntry } };
    const route: Route = { kind: "Project", projectId: project.id, cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" };
    const runtime = pageRuntime(route);
    const container = document.body.appendChild(document.createElement("div"));
    const root = createRoot(container);
    const hostedClock = vi.spyOn(Date, "now").mockReturnValue(december);
    answering = (path) => path === "/api/v1/project-session"
      ? new Response(JSON.stringify({ session: null }), { headers: { "content-type": "application/json" } })
      : new Response(JSON.stringify({ error: "not_found" }), { status: 404, headers: { "content-type": "application/json" } });
    cleanups.push(() => {
      hostedClock.mockRestore();
      answering = undefined;
      void act(() => root.unmount());
      void runtime.dispose();
    });
    await act(() => Promise.resolve(root.render(<OwnerAwards runtime={runtime} project={project} awardMonths={[]} networkPays={() => true} />)));
    const open = [...container.querySelectorAll("button")].find((button) => button.textContent?.trim() === "Open");
    expect(open).toBeDefined();
    await act(() => Promise.resolve(open?.click()));
    const nav = container.querySelector('[aria-label="Contribution month"]');
    const previous = nav?.querySelector<HTMLButtonElement>('[aria-label="Previous award month"]');
    expect({ month: nav?.textContent?.trim(), disabled: previous?.disabled }).toEqual({ month: "November 2026", disabled: false });
    await act(() => Promise.resolve(previous?.click()));
    expect({ month: nav?.textContent?.trim(), disabled: previous?.disabled }).toEqual({ month: "October 2026", disabled: true });
    const decemberBounds = { first: "2026-11", last: "2026-11", start: "2026-11" };
    expect({
      eliza: monthBounds("eliza", [], december, octoberEntry),
      beforeClose: monthBounds("eliza", [], Date.parse("2026-10-31T23:59:59.999Z"), octoberEntry),
      withoutRecord: monthBounds("eliza", [], december),
      unrelatedProject: monthBounds("slopdotcash", [], december, octoberEntry),
      earlierPublicCycle: monthBounds("eliza", ["2026-09"], december, octoberEntry),
    }).toEqual({
      eliza: { ...decemberBounds, first: "2026-10" },
      beforeClose: { first: "2026-11", last: "2026-09", start: "2026-09" },
      withoutRecord: decemberBounds,
      unrelatedProject: decemberBounds,
      earlierPublicCycle: { ...decemberBounds, first: "2026-09" },
    });
  });
});

// spec/frontend/projections.md, "Story: Let anyone fund a project from its public page and see who funded"; spec/frontend/projections.md, "The public page offers only a deposit, after the no-refund disclosure"; spec/frontend/projections.md, "Free funds show how many whole months of the current amount they cover"; spec/settlement/vaultDeposits.md, "The funders read lists the newest 50 deposits with the full count and names a depositor only by one public, open, wallet-signed registration"
describe("Public project funding", () => {
  const period = "2026-11";
  const deployment: FundingDeployment = { network: "base-mainnet", vault: nativeVault.vault, asset: nativeVault.asset, owner };
  const project: FundingProject = { id: "public-funding", slug: "public-funding", reward: { kind: "monthly-pool", monthlyCapMinor: "250000000" }, escrow: { chain: "base", deployments: [deployment] } };
  const offered = publicFunding(true, true, "NoSavedRequest");

  function publicPage() {
    const runtime = ManagedRuntime.make(vaultServices(project, deployment, period));
    cleanups.push(() => void runtime.dispose());
    return runtime;
  }

  const walletId = Effect.map(Effect.flatMap(WalletChoice, (choice) => choice.current()), (offers) => offers.find((offer) => offer.name === "Owner wallet")?.id ?? 0);
  const refusal = <A, E extends { readonly message: string }, R>(work: Effect.Effect<A, E, R>) => Effect.match(work, { onFailure: (error) => error.message, onSuccess: () => "sent" });

  it("a visitor's wallet and the owner's wallet are each offered only a deposit, and a withdrawal is refused before the wallet is asked", async () => {
    const visit = async (wallet: string, uuid: string) => {
      const chain = fakeChain({ atomic: false, send: "mine", wallet });
      const runtime = publicPage();
      return runtime.runPromise(Effect.gen(function* () {
        announce(uuid, chain.provider);
        const connection = yield* connectWallet(yield* walletId, true);
        const withdraw = yield* refusal(reviewAction(connection, "withdraw", "1", undefined, false, offered));
        return { offered, withdraw, held: savedRequestHeld(project, deployment, period, actor), sends: chain.seen.filter((method) => method === "eth_sendTransaction").length };
      }));
    };
    const shown = { offered: "OfferDeposit", withdraw: fundingMessages.manageWithdrawals, held: false, sends: 0 };
    expect(await visit(otherAccount.address, "1f2e3d4c-5b6a-4978-8a9b-0c1d2e3f4a5b")).toEqual(shown);
    expect(await visit(account.address, "2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d")).toEqual(shown);
  });

  it("a withdrawal saved on the manage page in the same tab reopens the public form, is checked and never sent again, and once it settles the form offers a deposit", async () => {
    const chain = fakeChain({ atomic: false, send: "unclear" });
    const keys = fundingKeys(project.id, deployment, period);
    const manage = started();
    await manage.runPromise(Effect.gen(function* () {
      announce("3b4c5d6e-7f8a-4b9c-8d0e-2f3a4b5c6d7e", chain.provider);
      const evm = yield* connected;
      const page = yield* ownerVaultPage(sessionSlots(), { creation: keys.creation, transfer: keys.transfer }, true);
      yield* page.follow(actor);
      yield* page.review("Transfer", 1n, quietPool, unreadLocks, "");
      yield* Effect.ignore(page.submit("Transfer", (beforePrompt) => sendTransfer(evm, nativeVault, "withdraw", "send", "1", "finalized", beforePrompt)));
    }));
    const runtime = publicPage();
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce("3b4c5d6e-7f8a-4b9c-8d0e-2f3a4b5c6d7e", chain.provider);
      const reopened = savedRequestHeld(project, deployment, period, actor);
      yield* followVault(actor);
      const label = yield* savedAction();
      const checking = publicFunding(true, true, savedFundingOf(false, true, label));
      const connection = yield* connectWallet(yield* walletId, true);
      const deposit = yield* refusal(reviewAction(connection, "deposit", "1", undefined, false, checking));
      yield* confirmTransferUnsent();
      const settled = savedRequestHeld(project, deployment, period, actor);
      return { reopened, label, checking, deposit, settled, after: publicFunding(true, true, savedFundingOf(false, settled, label)) };
    }));
    expect({ ...result, sends: chain.seen.filter((method) => method === "eth_sendTransaction").length }).toEqual({
      reopened: true,
      label: "Withdrawal",
      checking: "CheckSavedRequest",
      deposit: fundingMessages.waiting,
      settled: false,
      after: "OfferDeposit",
      sends: 1,
    });
  });

  const tokenDeployment: FundingDeployment = {
    network: "base-mainnet",
    vault: tokenVault.vault,
    asset: tokenVault.asset,
    owner,
    codeSha256,
    factory,
    factoryCodeSha256: codeSha256,
    registrar,
    feeRecipient,
    bindingDelaySeconds: "0",
    evmUpgrade: { vaultImplementation: factoryImplementation, vaultImplementationCodeSha256: codeSha256, factoryImplementation, factoryImplementationCodeSha256: codeSha256 },
  };
  const months = (one: string, three: string) => [{ label: "1 month", amount: one }, { label: "3 months", amount: three }];

  async function depositForm(id: string, props: Partial<VaultActionsProps>) {
    const container = document.body.appendChild(document.createElement("div"));
    const root = createRoot(container);
    const funded = { ...project, id, slug: id };
    cleanups.push(() => {
      root.unmount();
      void vaultRuntime(funded, tokenDeployment, period).dispose();
    });
    const show = (next: Partial<VaultActionsProps>) =>
      act(() => Promise.resolve(root.render(<VaultActions depositOnly project={funded} deployment={tokenDeployment} period={period} account={actor} onFinalized={() => undefined} {...next} />)));
    await show(props);
    const labeled = (label: string) => {
      const found = [...container.querySelectorAll("label")].find((entry) => entry.textContent === label)?.htmlFor;
      return found === undefined ? null : document.getElementById(found);
    };
    const button = (label: string) => [...container.querySelectorAll("button")].find((entry) => entry.textContent?.trim() === label);
    const press = async (label: string) => {
      await expect.poll(() => button(label)?.disabled, { timeout: 20_000 }).toBe(false);
      await act(() => Promise.resolve(button(label)?.click()));
    };
    const type = (text: string) =>
      act(() => {
        const input = labeled("Token amount") as HTMLInputElement;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, text);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        return Promise.resolve();
      });
    return {
      container,
      show,
      press,
      type,
      button,
      choose: (label: string) => act(() => Promise.resolve(labeled(label)?.click())),
      chosen: () => ["1 month", "3 months", "Another amount"].filter((label) => labeled(label)?.getAttribute("aria-checked") === "true"),
      amount: () => (labeled("Token amount") as HTMLInputElement | null)?.value,
      review: () => container.querySelector('[aria-label="Review vault action"]')?.textContent ?? undefined,
    };
  }

  // spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
  it("the form arrives with one month's amount, and only an untyped one follows the page", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", awardProxy: true, balance: 10n ** 12n });
    const form = await depositForm("suggested-amount", { suggested: months("1000", "3000") });
    act(() => announce("1f0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0b01", chain.provider, "Suggested wallet"));
    await form.press("Connect Suggested wallet");
    await expect.poll(form.amount).toBe("1000");
    expect(form.chosen()).toEqual(["1 month"]);
    await form.choose("3 months");
    expect([form.amount(), form.chosen()]).toEqual(["3000", ["3 months"]]);
    await form.show({ suggested: months("900", "2900") });
    expect([form.amount(), form.chosen()]).toEqual(["2900", ["3 months"]]);
    await form.press("Review deposit");
    await expect.poll(() => form.review() ?? "", { timeout: 20_000 }).toContain("2,900 USDC");
    await form.show({ suggested: months("800", "2800") });
    expect([form.amount(), form.review()?.includes("2,900 USDC")]).toEqual(["2900", true]);
    await form.choose("1 month");
    expect([form.amount(), form.review()]).toEqual(["800", undefined]);
    await form.type("50");
    expect([form.amount(), form.chosen()]).toEqual(["50", ["Another amount"]]);
    await form.show({ suggested: months("700", "2700") });
    expect([form.amount(), form.chosen()]).toEqual(["50", ["Another amount"]]);
    await form.show({ suggested: [] });
    expect([form.amount(), form.chosen(), form.container.textContent?.includes("Another amount")]).toEqual(["50", [], false]);
  });

  // spec/frontend/fundPool.md, "A deposit review opens only for the month and the balance the amount was made for"
  it("money another tab already deposited, or a new month, opens no review", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", approved: true, awardProxy: true, free: 5_000_000n });
    let outdated = 0;
    const props = (free: bigint, at: number): Partial<VaultActionsProps> => ({ suggested: months("5", "15"), counted: { free, period: periodContaining(at) }, onOutdated: () => (outdated += 1) });
    const today = nowSeconds();
    const form = await depositForm("already-held", props(0n, today));
    act(() => announce("1f0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0b0c", chain.provider, "Second wallet"));
    await form.press("Connect Second wallet");
    await expect.poll(form.amount).toBe("5");
    await form.press("Review deposit");
    await expect.poll(() => form.container.textContent, { timeout: 20_000 }).toContain("The vault already holds 5 USDC. This page is catching up; nothing more to send yet.");
    expect([form.review(), outdated, form.button("Confirm deposit in wallet")]).toEqual([undefined, 1, undefined]);
    await form.show(props(5_000_000n, today - 40 * 86_400));
    const asked = chain.seen.length;
    await form.press("Review deposit");
    await expect.poll(() => outdated).toBe(2);
    expect([form.review(), chain.seen.length]).toEqual([undefined, asked]);
    await form.show(props(5_000_000n, today));
    await form.press("Review deposit");
    await expect.poll(() => form.review() ?? "", { timeout: 20_000 }).toContain("5 USDC");
    expect([outdated, chain.mined]).toEqual([2, []]);
  });

  // spec/frontend/fundPool.md, "A deposit review opens only for the month and the balance the amount was made for"
  it("a month that turns while a review is open sends nothing", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", approved: true, awardProxy: true, free: 1_000_000n });
    let outdated = 0;
    const form = await depositForm("month-turned", { suggested: months("5", "15"), counted: { free: 1_000_000n, period: periodContaining(nowSeconds()) }, onOutdated: () => (outdated += 1) });
    act(() => announce(crypto.randomUUID(), chain.provider, "Turning wallet"));
    await form.press("Connect Turning wallet");
    await form.press("Review deposit");
    await expect.poll(() => form.button("Confirm deposit in wallet")?.disabled, { timeout: 20_000 }).toBe(false);
    monthLater();
    await form.press("Confirm deposit in wallet");
    await expect.poll(() => outdated, { timeout: 20_000 }).toBe(1);
    expect([form.review(), chain.seen.includes("eth_sendTransaction")]).toEqual([undefined, false]);
  });

  // spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
  it("an approved amount is the one deposited, whatever the page suggests meanwhile", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", awardProxy: true, balance: 10n ** 12n });
    const form = await depositForm("approving-amount", { suggested: months("1000", "3000") });
    act(() => announce("1f0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0b02", chain.provider, "Approving wallet"));
    await form.press("Connect Approving wallet");
    await form.choose("3 months");
    await form.press("Review deposit");
    await form.press("Approve exact token amount in wallet");
    await expect.poll(() => form.button("Check transaction")?.disabled, { timeout: 20_000 }).toBe(false);
    await form.show({ suggested: months("400", "1200") });
    chain.finalize();
    await expect.poll(() => form.review() ?? "", { timeout: 20_000 }).toContain("3,000 USDC");
    expect([form.amount(), form.chosen()]).toEqual(["3000", ["3 months"]]);
    await form.press("Confirm deposit in wallet");
    await expect.poll(() => chain.mined.at(-1)?.input, { timeout: 20_000 }).toBe(depositCalldata(3_000_000_000n));
  });

  // spec/frontend/fundPool.md, "A deposit review opens only for the month and the balance the amount was made for"
  it("the review after an approval compares with the balance the page counts from now", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", awardProxy: true, free: 5_000_000n });
    let outdated = 0;
    const props = (free: bigint): Partial<VaultActionsProps> => ({ suggested: months("5", "15"), counted: { free, period: periodContaining(nowSeconds()) }, onOutdated: () => (outdated += 1) });
    const form = await depositForm("approved-held", props(5_000_000n));
    act(() => announce("1f0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0b0d", chain.provider, "Approved wallet"));
    await form.press("Connect Approved wallet");
    await form.press("Review deposit");
    await form.press("Approve exact token amount in wallet");
    await expect.poll(() => form.button("Check transaction")?.disabled, { timeout: 20_000 }).toBe(false);
    await form.show(props(0n));
    chain.finalize();
    await expect.poll(() => form.container.textContent, { timeout: 20_000 }).toContain("The vault already holds 5 USDC.");
    expect([form.review(), outdated]).toEqual([undefined, 1]);
  });

  // spec/frontend/fundPool.md, "A balance known to be old asks for nothing"
  it("a form in use keeps its wallet and amount while the balance is read, and opens no review", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", approved: true, awardProxy: true });
    const form = await depositForm("waiting-form", { suggested: months("5", "15") });
    act(() => announce("1f0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0b0e", chain.provider, "Waiting wallet"));
    await form.press("Connect Waiting wallet");
    await expect.poll(form.amount).toBe("5");
    await form.type("7");
    await form.show({ waiting: true });
    expect([form.amount(), form.button("Review deposit")?.disabled, form.container.textContent?.includes("The vault's balance is being read.")]).toEqual(["7", true, true]);
    await form.show({ waiting: false });
    expect([form.amount(), form.button("Review deposit")?.disabled]).toEqual(["7", false]);
  });

  // spec/frontend/ownerVault.md, "A deposit asks the wallet only while the vault holds no more than its review showed"
  it.each([{ atomic: false, label: "Confirm deposit in wallet" }, { atomic: true, label: "Approve and deposit in wallet" }])("a deposit another tab made while the review is open stops the send (%o)", async ({ atomic, label }) => {
    const chain = fakeChain({ atomic, send: "mine", approved: !atomic, awardProxy: true, free: 1_000_000n });
    let outdated = 0;
    const asked: boolean[] = [];
    const onDepositSent = () => asked.push(chain.seen.some((method) => method === "eth_sendTransaction" || method === "wallet_sendCalls"));
    const form = await depositForm(`risen-${String(atomic)}`, { suggested: months("5", "15"), onOutdated: () => (outdated += 1), onDepositSent });
    act(() => announce(crypto.randomUUID(), chain.provider, "Racing wallet"));
    await form.press("Connect Racing wallet");
    await form.press("Review deposit");
    await expect.poll(() => form.review() ?? "", { timeout: 20_000 }).toContain("5 USDC");
    chain.receive(5_000_000n);
    await form.press(label);
    await expect.poll(() => form.container.textContent, { timeout: 20_000 }).toContain("The vault received 5 USDC since you opened this. Check the amount again.");
    expect([form.review(), outdated, chain.mined, asked, chain.seen.filter((method) => method === "eth_sendTransaction" || method === "wallet_sendCalls")]).toEqual([undefined, 1, [], [], []]);
    await form.press("Review deposit");
    await form.press(label);
    await expect.poll(() => chain.mined.map((entry) => entry.input), { timeout: 20_000 }).toContain(depositCalldata(5_000_000n));
    expect(asked).toEqual([false]);
  });

  // spec/frontend/projections.md, "A public deposit asks the wallet only while the project stands as it was reviewed"
  it.each([
    { atomic: false, approved: false, label: "Approve exact token amount in wallet" },
    { atomic: false, approved: true, label: "Confirm deposit in wallet" },
    { atomic: true, approved: false, label: "Approve and deposit in wallet" },
  ])("a public deposit reads the project again right before the wallet is asked (%o)", async ({ atomic, approved, label }) => {
    const chain = fakeChain({ atomic, send: "mine", approved, awardProxy: true, balance: 10n ** 12n });
    const id = `standing-${String(atomic)}-${String(approved)}`;
    let answer: "same" | "unread" | "paused" = "same";
    answering = (path) => {
      if (path !== `/api/v1/projects/${id}`) return undefined;
      if (answer === "unread") return Response.json({ error: "unavailable", message: "Unavailable." }, { status: 503 });
      const now = { ...project, id, slug: id, status: answer === "paused" ? "paused" : "active", escrow: { ...project.escrow, deployments: [tokenDeployment] } };
      return Response.json({ schemaVersion: "1", project: now, revision: 2, manifestSha256: "a".repeat(64), updatedAt: "2026-12-01T00:00:00.000Z", skillsPublished: false, vetting: {} });
    };
    cleanups.push(() => (answering = undefined));
    const moved: string[] = [];
    const form = await depositForm(id, { suggested: months("5", "15"), onProjectMoved: ({ message }) => moved.push(message) });
    const prompts = () => chain.seen.filter((method) => method === "eth_sendTransaction" || method === "wallet_sendCalls");
    const alert = () => form.container.querySelector('[role="alert"]')?.textContent;
    act(() => announce(crypto.randomUUID(), chain.provider, "Public wallet"));
    await form.press("Connect Public wallet");
    answer = "unread";
    await form.press("Review deposit");
    await expect.poll(alert, { timeout: 20_000 }).toBe("The project could not be read, so nothing was sent. Try again.");
    expect(form.review()).toBeUndefined();
    answer = "same";
    await form.press("Review deposit");
    await expect.poll(() => form.button(label)?.disabled, { timeout: 20_000 }).toBe(false);
    answer = "unread";
    await form.press(label);
    await expect.poll(alert, { timeout: 20_000 }).toBe("The project could not be read, so nothing was sent. Try again.");
    expect([prompts(), form.review() === undefined, moved]).toEqual([[], false, []]);
    answer = "paused";
    await form.press(label);
    await expect.poll(() => moved, { timeout: 20_000 }).toEqual(["This project was paused or closed, so it takes no deposits now. No new deposit was sent."]);
    expect([prompts(), form.review()]).toEqual([[], undefined]);
    answer = "same";
    await form.press("Review deposit");
    await form.press(label);
    await expect.poll(() => prompts().length, { timeout: 20_000 }).toBe(1);
  });

  // spec/frontend/projections.md, "A public deposit asks the wallet only while the project stands as it was reviewed"; spec/frontend/ownerVault.md, "A deposit asks the wallet only while the vault holds no more than its review showed"
  it.each([
    { atomic: false, approved: true, change: "deposit", label: "Confirm deposit in wallet" },
    { atomic: false, approved: true, change: "network", label: "Confirm deposit in wallet" },
    { atomic: false, approved: false, change: "network", label: "Approve exact token amount in wallet" },
    { atomic: true, approved: false, change: "deposit", label: "Approve and deposit in wallet" },
    { atomic: true, approved: false, change: "network", label: "Approve and deposit in wallet" },
  ] as const)("a change made while the project is read again stops the send (%o)", async ({ atomic, approved, change, label }) => {
    const chain = fakeChain({ atomic, send: "mine", approved, awardProxy: true, balance: 10n ** 12n, free: 1_000_000n });
    const id = `slow-project-${String(atomic)}-${String(approved)}-${change}`;
    let reading: (() => void) | undefined;
    let slow = false;
    answering = (path) => {
      if (path !== `/api/v1/projects/${id}`) return undefined;
      const now = { ...project, id, slug: id, status: "active", escrow: { ...project.escrow, deployments: [tokenDeployment] } };
      const answer = () => Response.json({ schemaVersion: "1", project: now, revision: 2, manifestSha256: "a".repeat(64), updatedAt: "2026-12-01T00:00:00.000Z", skillsPublished: false, vetting: {} });
      return slow ? new Promise<Response>((resolve) => (reading = () => resolve(answer()))) : answer();
    };
    cleanups.push(() => (answering = undefined));
    const form = await depositForm(id, { suggested: months("5", "15"), onProjectMoved: () => undefined });
    act(() => announce(crypto.randomUUID(), chain.provider, "Slow wallet"));
    await form.press("Connect Slow wallet");
    await form.press("Review deposit");
    await expect.poll(() => form.button(label)?.disabled, { timeout: 20_000 }).toBe(false);
    slow = true;
    await form.press(label);
    await expect.poll(() => reading !== undefined, { timeout: 20_000 }).toBe(true);
    if (change === "deposit") chain.receive(5_000_000n);
    else await chain.provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x1" }] });
    reading?.();
    await expect.poll(() => form.container.textContent, { timeout: 20_000 }).toContain(change === "deposit" ? "The vault received 5 USDC since you opened this. Check the amount again." : "Switch your wallet to ");
    expect(chain.seen.filter((method) => method === "eth_sendTransaction" || method === "wallet_sendCalls")).toEqual([]);
  });

  // spec/frontend/ownerVault.md, "A deposit asks the wallet only while the vault holds no more than its review showed"
  it.each([
    { send: "approval", approved: false, fails: "totals", label: "Approve exact token amount in wallet" },
    { send: "withdrawal", approved: true, fails: "totals", label: "Confirm withdrawal in wallet" },
    { send: "deposit", approved: true, fails: "allowance", label: "Confirm deposit in wallet" },
  ] as const)("another failed read before the wallet opens keeps its own words (%o)", async ({ send, approved, fails, label }) => {
    const chain = fakeChain({ atomic: false, send: "mine", approved, awardProxy: true });
    const withdrawal = send === "withdrawal";
    const form = await depositForm(`own-words-${send}`, withdrawal ? { depositOnly: false, pledgeSupport: true } : { suggested: months("5", "15") });
    act(() => announce(crypto.randomUUID(), chain.provider, "Plain wallet"));
    await form.press("Connect Plain wallet");
    if (withdrawal) {
      await expect.poll(() => form.container.textContent, { timeout: 20_000 }).toContain("Withdraw free funds");
      await form.choose("Withdraw free funds");
      await form.type("5");
    }
    await form.press(withdrawal ? "Review withdrawal" : "Review deposit");
    await expect.poll(() => form.button(label)?.disabled, { timeout: 20_000 }).toBe(false);
    chain.failReadsAfter(0, fails === "totals" ? undefined : "0xdd62ed3e");
    await form.press(label);
    await expect.poll(() => form.container.querySelector('[role="alert"]')?.textContent, { timeout: 20_000 }).toBe("RPC timeout");
    expect(chain.seen.includes("eth_sendTransaction")).toBe(false);
  });

  // spec/frontend/ownerVault.md, "A deposit asks the wallet only while the vault holds no more than its review showed"
  it.each([0, 1])("a balance that cannot be read before the wallet opens sends nothing (after %i reads)", async (reads) => {
    const chain = fakeChain({ atomic: false, send: "mine", approved: true, awardProxy: true });
    const form = await depositForm(`unread-${reads}`, { suggested: months("5", "15") });
    act(() => announce(crypto.randomUUID(), chain.provider, "Unread wallet"));
    await form.press("Connect Unread wallet");
    await form.press("Review deposit");
    await expect.poll(() => form.review() ?? "", { timeout: 20_000 }).toContain("5 USDC");
    chain.failReadsAfter(reads);
    await form.press("Confirm deposit in wallet");
    await expect.poll(() => form.container.querySelector('[role="alert"]')?.textContent, { timeout: 20_000 }).toBe("The vault's balance could not be checked, so nothing was sent. Try again.");
    expect([form.review()?.includes("5 USDC"), chain.seen.includes("eth_sendTransaction")]).toEqual([true, false]);
  });

  const arrivedNotice = "A deposit of 5 USDC has arrived and is waiting to be final. Nothing needs to be sent now. Come back in a little while.";
  const walletAsked = (seen: ReadonlyArray<string>) => seen.filter((method) => method === "eth_sendTransaction" || method === "wallet_sendCalls").length;

  // spec/frontend/ownerVault.md, "A deposit asks the wallet only while the vault holds no more than its review showed"
  it("a deposit that is not final yet opens no review, and one can be opened again once it is", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", approved: true, awardProxy: true, free: 1_000_000n });
    const form = await depositForm("arrived-before", { suggested: months("5", "15") });
    act(() => announce(crypto.randomUUID(), chain.provider, "Early wallet"));
    await form.press("Connect Early wallet");
    chain.arrive(5_000_000n);
    await form.press("Review deposit");
    await expect.poll(() => form.container.textContent, { timeout: 20_000 }).toContain(arrivedNotice);
    expect([form.review(), walletAsked(chain.seen)]).toEqual([undefined, 0]);
    chain.settle();
    await form.press("Check again");
    await expect.poll(() => form.container.textContent?.includes(arrivedNotice)).toBe(false);
    await form.press("Review deposit");
    await expect.poll(() => form.review() ?? "", { timeout: 20_000 }).toContain("5 USDC");
  });

  // spec/frontend/ownerVault.md, "A deposit asks the wallet only while the vault holds no more than its review showed"
  it.each([
    { atomic: false, label: "Confirm deposit in wallet" },
    { atomic: true, label: "Approve and deposit in wallet" },
  ])("a deposit that is not final yet stops the send of an open review (%o)", async ({ atomic, label }) => {
    const chain = fakeChain({ atomic, send: "mine", approved: !atomic, awardProxy: true, free: 1_000_000n });
    const form = await depositForm(`arrived-open-${String(atomic)}`, { suggested: months("5", "15") });
    act(() => announce(crypto.randomUUID(), chain.provider, "Arrived wallet"));
    await form.press("Connect Arrived wallet");
    await form.press("Review deposit");
    await expect.poll(() => form.button(label)?.disabled, { timeout: 20_000 }).toBe(false);
    chain.arrive(5_000_000n);
    await form.press(label);
    await expect.poll(() => form.container.textContent, { timeout: 20_000 }).toContain(arrivedNotice);
    expect([form.review(), walletAsked(chain.seen)]).toEqual([undefined, 0]);
  });

  // spec/frontend/ownerVault.md, "A deposit asks the wallet only while the vault holds no more than its review showed"
  it.each([1, 2, 3].flatMap((reads) => [
    { reads, atomic: false, label: "Confirm deposit in wallet" },
    { reads, atomic: true, label: "Approve and deposit in wallet" },
  ]))("a deposit that becomes final between the send's own reads stops it (%o)", async ({ reads, atomic, label }) => {
    const chain = fakeChain({ atomic, send: "mine", approved: !atomic, awardProxy: true, free: 1_000_000n });
    const form = await depositForm(`settles-${String(reads)}-${String(atomic)}`, { suggested: months("5", "15") });
    act(() => announce(crypto.randomUUID(), chain.provider, "Settling wallet"));
    await form.press("Connect Settling wallet");
    await form.press("Review deposit");
    await expect.poll(() => form.button(label)?.disabled, { timeout: 20_000 }).toBe(false);
    chain.arrive(5_000_000n);
    chain.settleAfterReads(reads);
    await form.press(label);
    await expect.poll(() => [walletAsked(chain.seen), form.review()], { timeout: 20_000 }).toEqual([0, undefined]);
    expect(form.container.textContent).toMatch(/A deposit of 5 USDC has arrived|The vault received 5 USDC since you opened this/);
    expect(walletAsked(chain.seen)).toBe(0);
  });

  // spec/frontend/ownerVault.md, "A deposit asks the wallet only while the vault holds no more than its review showed"
  it("a deposit that arrives while a token approval settles opens no deposit review", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", awardProxy: true, free: 1_000_000n });
    const form = await depositForm("arrived-approval", { suggested: months("5", "15") });
    act(() => announce(crypto.randomUUID(), chain.provider, "Arrived approval wallet"));
    await form.press("Connect Arrived approval wallet");
    await form.press("Review deposit");
    await form.press("Approve exact token amount in wallet");
    await expect.poll(() => form.button("Check transaction")?.disabled, { timeout: 20_000 }).toBe(false);
    chain.arrive(5_000_000n);
    chain.finalize();
    await expect.poll(() => form.container.textContent, { timeout: 20_000 }).toContain(arrivedNotice);
    expect([form.review(), chain.mined.length]).toEqual([undefined, 1]);
  });

  // spec/frontend/ownerVault.md, "A deposit asks the wallet only while the vault holds no more than its review showed"
  it("a latest balance that is lower than the final one stops no deposit, and one that cannot be read sends nothing", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", approved: true, awardProxy: true, free: 1_000_000n });
    const form = await depositForm("latest-lower", { suggested: months("5", "15") });
    act(() => announce(crypto.randomUUID(), chain.provider, "Lower wallet"));
    await form.press("Connect Lower wallet");
    chain.arrive(-500_000n);
    await form.press("Review deposit");
    await expect.poll(() => form.button("Confirm deposit in wallet")?.disabled, { timeout: 20_000 }).toBe(false);
    chain.failReadsAfter(0, undefined, "latest");
    await form.press("Confirm deposit in wallet");
    await expect.poll(() => form.container.querySelector('[role="alert"]')?.textContent, { timeout: 20_000 }).toBe("The vault's balance could not be checked, so nothing was sent. Try again.");
    expect(walletAsked(chain.seen)).toBe(0);
    chain.failReadsAfter(Number.POSITIVE_INFINITY);
    await form.press("Confirm deposit in wallet");
    await expect.poll(() => chain.mined.map((entry) => entry.input), { timeout: 20_000 }).toContain(depositCalldata(5_000_000n));
  });

  // spec/frontend/ownerVault.md, "A deposit asks the wallet only while the vault holds no more than its review showed"
  it("money that arrives while a token approval settles opens no deposit review", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", awardProxy: true, free: 1_000_000n });
    const form = await depositForm("risen-approval", { suggested: months("5", "15") });
    act(() => announce(crypto.randomUUID(), chain.provider, "Approval wallet"));
    await form.press("Connect Approval wallet");
    await form.press("Review deposit");
    await form.press("Approve exact token amount in wallet");
    await expect.poll(() => form.button("Check transaction")?.disabled, { timeout: 20_000 }).toBe(false);
    chain.receive(5_000_000n);
    chain.finalize();
    await expect.poll(() => form.container.textContent, { timeout: 20_000 }).toContain("The vault received 5 USDC since you opened this.");
    expect([form.review(), chain.mined.length]).toEqual([undefined, 1]);
  });

  async function solanaSend(live: string | null, status?: string, whileRead?: string) {
    const [{ wallet, solanaWallet, signed }, program, vault] = await Promise.all([solanaSigner("Funding Solana", "solana:devnet"), solanaKey(), solanaKey()]);
    cleanups.push(getWallets().register(solanaWallet));
    const blockhash = base58Encode(new Uint8Array(32).fill(9));
    const compiled = compileLegacy({ payer: wallet.address as never, blockhash: blockhash as never, instructions: fundingInstructions({ program: program.address as never, project: vault.address as never, wallet: wallet.address as never, owner: wallet.address as never, asset: { kind: "Native" }, operation: "deposit", gross: 2_000_000_000n } as never) });
    if (compiled.kind !== "compiled") throw new Error("message refused");
    const transaction = base64Encode(unsignedWire(compiled.bytes));
    let free: string | null = "1000000";
    answering = (path) => {
      if (path === `/api/v1/projects/${project.id}`) {
        const now = { ...project, status, escrow: { chain: "solana", deployments: [solana] } };
        free = whileRead ?? free;
        return Response.json({ schemaVersion: "1", project: now, revision: 2, manifestSha256: "a".repeat(64), updatedAt: "2026-12-01T00:00:00.000Z", skillsPublished: false, vetting: {} });
      }
      if (!path.endsWith("/solana-funding")) return undefined;
      if (free === null) return new Response(JSON.stringify({ error: "unavailable", message: "" }), { status: 503, headers: { "content-type": "application/json" } });
      const plan = { operation: "deposit", wallet: wallet.address, gross: "2000000000", blockhash, lastValidBlockHeight: 100, transaction, networkFeeLamports: "5000", tokenProgram: "11111111111111111111111111111111", fee: "0", net: "2000000000", decimals: 9, freeBalance: free };
      return new Response(JSON.stringify({ plan }), { status: 200, headers: { "content-type": "application/json" } });
    };
    cleanups.push(() => {
      answering = undefined;
    });
    const solana: FundingDeployment = { network: "solana-devnet", vault: vault.address, asset: "11111111111111111111111111111111", owner: wallet.address, programId: program.address, projectPda: vault.address };
    const funded = { ...project, escrow: { chain: "solana", deployments: [solana] } };
    const runtime = ManagedRuntime.make(vaultServices(funded, solana, period));
    cleanups.push(() => void runtime.dispose());
    const sent = await runtime.runPromise(Effect.gen(function* () {
      const offers = yield* Effect.flatMap(WalletChoice, (choice) => choice.current());
      const connection = yield* connectWallet(offers.find((offer) => offer.name === "Funding Solana")?.id ?? 0, true);
      yield* followVault(actor);
      const reviewed = yield* reviewAction(connection, "deposit", "2", undefined, false, offered);
      free = live;
      return yield* Effect.match(sendAction(connection, reviewed, "2", offered, undefined, status === undefined ? undefined : { project: funded, deployment: solana, period }), { onFailure: (error) => error.message, onSuccess: (done) => (done.rose ? done.message : "sent") });
    }));
    return [sent, signed.length];
  }

  // spec/frontend/ownerVault.md, "A deposit asks the wallet only while the vault holds no more than its review showed"
  it.each([{ live: "6000000", unread: false }, { live: null, unread: true }])("a Solana deposit is not signed when the vault received money or cannot be read (%o)", async ({ live, unread }) => {
    expect(await solanaSend(live)).toEqual([unread ? "The vault's balance could not be checked, so nothing was sent. Try again." : "The vault received 0.005 SOL since you opened this. Check the amount again.", 0]);
  });

  // spec/frontend/projections.md, "A public deposit asks the wallet only while the project stands as it was reviewed"
  it("a public Solana deposit is not signed when the vault received money while the project was read", async () => {
    expect(await solanaSend("1000000", "active", "6000000")).toEqual(["The vault received 0.005 SOL since you opened this. Check the amount again.", 0]);
  });

  // spec/frontend/projections.md, "A public deposit asks the wallet only while the project stands as it was reviewed"
  it("a public Solana deposit is not signed once the project is paused", async () => {
    expect(await solanaSend("1000000", "paused")).toEqual(["This project was paused or closed, so it takes no deposits now. No new deposit was sent.", 0]);
  });

  // spec/frontend/fundPool.md, "A balance known to be old asks for nothing"
  it("an open review cannot be sent while the balance is read, and closes when it turns out higher", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", approved: true, awardProxy: true, free: 1_000_000n });
    const props = (free: bigint, waiting: boolean): Partial<VaultActionsProps> => ({ suggested: months("5", "15"), counted: { free, period: periodContaining(nowSeconds()) }, waiting });
    let outdated = 0;
    const form = await depositForm("waiting-review", { ...props(1_000_000n, false), onOutdated: () => (outdated += 1) });
    act(() => announce(crypto.randomUUID(), chain.provider, "Reviewing wallet"));
    await form.press("Connect Reviewing wallet");
    await form.press("Review deposit");
    await expect.poll(() => form.button("Confirm deposit in wallet")?.disabled, { timeout: 20_000 }).toBe(false);
    await form.show(props(1_000_000n, true));
    expect([form.button("Confirm deposit in wallet")?.disabled, form.container.textContent?.includes("The vault's balance is being read. You can review once it is.")]).toEqual([true, true]);
    await form.show(props(1_000_000n, false));
    expect(form.button("Confirm deposit in wallet")?.disabled).toBe(false);
    await form.show(props(6_000_000n, true));
    expect(form.review()).toBeDefined();
    await form.show({ ...props(6_000_000n, false), onOutdated: () => (outdated += 1) });
    await expect.poll(() => form.review() === undefined, { timeout: 5_000 }).toBe(true);
    expect([form.container.textContent?.includes("The vault received 5 USDC since you opened this. Check the amount again."), outdated, chain.mined]).toEqual([true, 1, []]);
  });

  // spec/frontend/fundPool.md, "A balance known to be old asks for nothing"
  it("a page balance that was already above the vault's closes no review", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", approved: true, awardProxy: true, free: 1_000_000n });
    let outdated = 0;
    const props = (free: bigint): Partial<VaultActionsProps> => ({ suggested: months("5", "15"), counted: { free, period: periodContaining(nowSeconds()) }, onOutdated: () => (outdated += 1) });
    const form = await depositForm("older-higher", props(6_000_000n));
    act(() => announce(crypto.randomUUID(), chain.provider, "Older wallet"));
    await form.press("Connect Older wallet");
    await form.press("Review deposit");
    await expect.poll(() => form.button("Confirm deposit in wallet")?.disabled, { timeout: 20_000 }).toBe(false);
    for (const free of [6_000_000n, 1_000_000n, 6_000_000n]) {
      await form.show(props(free));
      await Effect.runPromise(Effect.sleep(300));
      expect([free, form.review()?.includes("5 USDC"), outdated]).toEqual([free, true, 0]);
    }
    await form.press("Confirm deposit in wallet");
    await expect.poll(() => chain.mined.map((entry) => entry.input), { timeout: 20_000 }).toEqual([depositCalldata(5_000_000n)]);
  });

  // spec/frontend/fundPool.md, "A balance known to be old asks for nothing"
  it("the review that follows an approval waits until the balance is read", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", awardProxy: true, balance: 10n ** 12n });
    const form = await depositForm("held-approval", { suggested: months("1000", "3000") });
    act(() => announce(crypto.randomUUID(), chain.provider, "Held wallet"));
    await form.press("Connect Held wallet");
    await form.press("Review deposit");
    await form.press("Approve exact token amount in wallet");
    await expect.poll(() => form.button("Check transaction")?.disabled, { timeout: 20_000 }).toBe(false);
    await form.show({ suggested: months("1000", "3000"), waiting: true });
    chain.finalize();
    await expect.poll(() => form.button("Check transaction"), { timeout: 20_000 }).toBe(undefined);
    await Effect.runPromise(Effect.sleep(1_000));
    expect(form.review()).toBe(undefined);
    await form.show({ suggested: months("1000", "3000"), waiting: false });
    await expect.poll(() => form.review() ?? "", { timeout: 20_000 }).toContain("1,000 USDC");
  });

  // spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
  it("a finished deposit is not suggested again until the page suggests something new", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", approved: true, awardProxy: true, balance: 10n ** 12n });
    const form = await depositForm("finished-deposit", { suggested: months("1000", "3000") });
    act(() => announce("1f0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0b08", chain.provider, "Finishing wallet"));
    await form.press("Connect Finishing wallet");
    await form.press("Review deposit");
    await form.press("Confirm deposit in wallet");
    await expect.poll(() => form.container.querySelector(`[href$="${hash("1")}"]`) !== null, { timeout: 20_000 }).toBe(true);
    chain.finalize();
    await expect.poll(form.amount, { timeout: 20_000 }).toBe("");
    await form.show({ suggested: months("1000", "3000") });
    expect([form.amount(), form.chosen(), form.button("Review deposit")?.disabled]).toEqual(["", ["Another amount"], true]);
    await form.choose("3 months");
    expect([form.amount(), form.chosen()]).toEqual(["3000", ["3 months"]]);
  });

  // spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
  it("new suggestions fill in again after a finished deposit", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", approved: true, awardProxy: true, balance: 10n ** 12n });
    const form = await depositForm("refilled-deposit", { suggested: months("1000", "3000") });
    act(() => announce("1f0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0b09", chain.provider, "Refilling wallet"));
    await form.press("Connect Refilling wallet");
    await form.type("70");
    await form.press("Review deposit");
    await form.press("Confirm deposit in wallet");
    await expect.poll(() => chain.mined.at(-1)?.input, { timeout: 20_000 }).toBe(depositCalldata(70_000_000n));
    chain.finalize();
    await expect.poll(form.amount, { timeout: 20_000 }).toBe("");
    await form.show({ suggested: months("930", "2930") });
    expect([form.amount(), form.chosen()]).toEqual(["930", ["1 month"]]);
  });

  const heldRequests = (provider: { request: (asked: { method: string; params?: readonly unknown[] }) => Promise<unknown> }) => {
    const request = provider.request.bind(provider);
    const waiting: Array<() => void> = [];
    const held = { method: "", waiting, release: () => { held.method = ""; for (const go of waiting.splice(0)) go(); } };
    provider.request = async (asked) => {
      if (asked.method === held.method) {
        held.method = "";
        await new Promise<void>((go) => waiting.push(go));
      }
      return request(asked);
    };
    return held;
  };

  // spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
  it("a second, late result of one approval brings nothing back", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", awardProxy: true, balance: 10n ** 12n });
    const held = heldRequests(chain.provider);
    const form = await depositForm("late-approval", { suggested: months("1000", "3000") });
    act(() => announce("1f0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0b0a", chain.provider, "Late wallet"));
    await form.press("Connect Late wallet");
    await form.press("Review deposit");
    held.method = "eth_getTransactionReceipt";
    await form.press("Approve exact token amount in wallet");
    await expect.poll(() => held.waiting.length, { timeout: 20_000 }).toBe(1);
    chain.finalize();
    await form.press("Check transaction");
    await expect.poll(() => form.review() ?? "", { timeout: 20_000 }).toContain("1,000 USDC");
    await form.type("50");
    const asked = chain.seen.length;
    held.release();
    await expect.poll(() => chain.seen.length, { timeout: 20_000 }).toBeGreaterThan(asked + 2);
    await Effect.runPromise(Effect.sleep(500));
    expect([form.amount(), form.review()]).toEqual(["50", undefined]);
  });

  // spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
  it("the review an approval opens is dropped when the amount changed meanwhile", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", awardProxy: true, balance: 10n ** 12n });
    const held = heldRequests(chain.provider);
    const form = await depositForm("dropped-review", { suggested: months("1000", "3000") });
    act(() => announce("1f0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0b0b", chain.provider, "Dropping wallet"));
    await form.press("Connect Dropping wallet");
    await form.press("Review deposit");
    await form.press("Approve exact token amount in wallet");
    await expect.poll(() => form.container.querySelector(`[href$="${hash("1")}"]`) !== null, { timeout: 20_000 }).toBe(true);
    held.method = "eth_call";
    chain.finalize();
    await expect.poll(() => [held.waiting.length, form.amount()], { timeout: 20_000 }).toEqual([1, "1000"]);
    await form.type("50");
    const asked = chain.seen.length;
    held.release();
    await expect.poll(() => chain.seen.length, { timeout: 20_000 }).toBeGreaterThan(asked + 2);
    await Effect.runPromise(Effect.sleep(500));
    expect([form.amount(), form.review()]).toEqual(["50", undefined]);
  });

  // spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
  it("a token with 18 decimals is filled in whole tokens and reviewed and sent to the last base unit", async () => {
    const gross = 530_000_000_000_000_000_000_000n;
    const chain = fakeChain({ atomic: true, send: "mine", awardProxy: true, decimals: 18, balance: gross });
    const form = await depositForm("eighteen-decimals", { suggested: months("530000", "1590000") });
    act(() => announce("1f0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0b03", chain.provider, "Eighteen wallet"));
    await form.press("Connect Eighteen wallet");
    await expect.poll(form.amount).toBe("530000");
    await form.press("Review deposit");
    await expect.poll(() => form.review() ?? "", { timeout: 20_000 }).toContain("530,000");
    await form.press("Approve and deposit in wallet");
    await expect.poll(() => chain.mined.map((entry) => entry.input), { timeout: 20_000 }).toContain(depositCalldata(gross));
  });

  // spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
  it("a wallet connected at the vault setup is connected here without a request, and one that shares nothing is not", async () => {
    const chain = fakeChain({ atomic: false, send: "mine" });
    const strange = signingWallet();
    strange.selected = undefined;
    const setup = setupRuntime(setupTerms("offered-setup"));
    const current = Effect.flatMap(WalletChoice, (choice) => choice.current());
    await setup.runPromise(current);
    announce("1f0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0b04", strange, "Strange wallet");
    announce("1f0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0b05", chain.provider, "Setup wallet");
    const offers = await setup.runPromise(current);
    const offer = (name: string) => offers.find((entry) => entry.name === name)?.id ?? 0;
    const form = await depositForm("offered-wallet", { suggested: months("1000", "3000"), connectOffer: offer("Setup wallet") });
    await expect.poll(form.amount).toBe("1000");
    expect(chain.seen.filter((method) => !["eth_accounts", "eth_chainId"].includes(method))).toEqual([]);
    await form.press("Choose another wallet");
    await expect.poll(() => form.button("Connect Setup wallet")?.disabled).toBe(false);
    expect(form.amount()).toBe(undefined);
    const refused = await depositForm("offered-stranger", { suggested: months("1000", "3000"), connectOffer: offer("Strange wallet") });
    await expect.poll(() => strange.asked).toEqual(["eth_accounts"]);
    expect([refused.button("Connect Strange wallet")?.disabled, refused.amount(), refused.container.querySelector('[role="alert"]')]).toEqual([false, undefined, null]);
  });

  // spec/frontend/ownerVault.md, "A wallet reply settles only its own attempt; an unclear one waits for the owner"
  it("a signed-out sponsor's approval leads to the deposit, and the deposit shows as sent", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", awardProxy: true, balance: 10n ** 12n });
    const form = await depositForm("signed-out-deposit", { account: 0, suggested: months("1000", "3000") });
    act(() => announce("1f0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0b06", chain.provider, "Sponsor wallet"));
    await form.press("Connect Sponsor wallet");
    await form.press("Review deposit");
    await form.press("Approve exact token amount in wallet");
    await expect.poll(() => form.container.querySelector(`[href$="${hash("1")}"]`) !== null, { timeout: 20_000 }).toBe(true);
    chain.finalize(10n);
    await form.press("Confirm deposit in wallet");
    await expect.poll(() => form.container.querySelector(`[href$="${hash("2")}"]`) !== null, { timeout: 20_000 }).toBe(true);
    expect(chain.mined.map((entry) => entry.input).at(-1)).toBe(depositCalldata(1_000_000_000n));
    expect([form.container.querySelector("input"), form.review(), form.button("Review deposit"), form.button("Confirm deposit in wallet")]).toEqual([null, undefined, undefined, undefined]);
  });

  // spec/frontend/ownerVault.md, "A wallet reply settles only its own attempt; an unclear one waits for the owner"
  it("a signed-out sponsor who declines the deposit is back at its review", async () => {
    const chain = fakeChain({ atomic: false, send: "declined", approved: true, awardProxy: true, balance: 10n ** 12n });
    const form = await depositForm("signed-out-decline", { account: 0, suggested: months("1000", "3000") });
    act(() => announce("1f0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0b07", chain.provider, "Refusing wallet"));
    await form.press("Connect Refusing wallet");
    await form.press("Review deposit");
    await form.press("Confirm deposit in wallet");
    await expect.poll(() => form.container.textContent, { timeout: 20_000 }).toContain("You declined the wallet request. Nothing was sent.");
    await expect.poll(() => form.button("Confirm deposit in wallet")?.disabled, { timeout: 5_000 }).toBe(false);
    expect([form.review()?.includes("1,000 USDC"), form.amount(), chain.mined.length]).toEqual([true, "1000", 0]);
  });

  it("free funds of 253 USDC against 250 a month cover one month, less than 250 covers less than one, and a vault with no free balance on record shows nothing", () => {
    const now = periodContaining(nowSeconds());
    const normalize = (coverage: ReturnType<typeof publicCoverage>) => (coverage.tag === "Covers" ? { tag: coverage.tag, months: toAmount(fromAmount(coverage.months)) } : coverage);
    const covered = (freeBalance: string | null) => normalize(publicCoverage(lockProject, [{ ...usdcSnapshot, freeBalance }], () => true, now));
    expect([covered("253000000"), covered("249999999"), covered(null), normalize(publicCoverage(lockProject, [{ ...usdcSnapshot, freeBalance: "253000000" }], () => false, now))]).toEqual([
      { tag: "Covers", months: toAmount(1n) },
      { tag: "Covers", months: toAmount(0n) },
      { tag: "NoCoverage" },
      { tag: "NoCoverage" },
    ]);
  });

  it("a failed funders read offers Retry and never an empty list, a reply naming another project is refused, and only a reply naming this project lists its deposits", async () => {
    const row = { id: "d1", projectId: "slop", network: "base-mainnet", chain: "base", vault: usdcSnapshot.vault, depositor: otherAccount.address, githubLogin: null, amountBase: "253000000", assetAddress: usdcSnapshot.assetAddress, assetDecimals: 6, transactionId: hash("d"), depositedAt: "2026-11-20T12:00:00.000Z" };
    const replies = [
      new Response(JSON.stringify({ error: "unavailable", message: "Unavailable" }), { status: 503, headers: { "content-type": "application/json" } }),
      new Response(JSON.stringify({ projectId: "other", deposits: [{ ...row, projectId: "other" }], total: 1, servedAt: "2026-11-20T12:00:00.000Z" }), { status: 200, headers: { "content-type": "application/json" } }),
      new Response(JSON.stringify({ projectId: "slop", deposits: [row], total: 3, servedAt: "2026-11-20T12:00:00.000Z" }), { status: 200, headers: { "content-type": "application/json" } }),
    ];
    const asked: string[] = [];
    const fetch = (input: RequestInfo | URL) => {
      asked.push(new URL(input instanceof Request ? input.url : String(input), location.origin).pathname);
      return Promise.resolve(replies.shift() ?? new Response("{}", { status: 500 }));
    };
    const runtime = ManagedRuntime.make(Layer.provide(fundersServicesOf(), Layer.succeed(FetchHttpClient.Fetch, fetch)));
    cleanups.push(() => void runtime.dispose());
    const views = await runtime.runPromise(Effect.gen(function* () {
      const read = yield* ReadMachine;
      const shown: Array<readonly [string, number | undefined]> = [];
      for (let attempt = 0; attempt < 3; attempt++) {
        const value = yield* showFunders("slop");
        shown.push([fundersView(true, (yield* read.get()).status), value?.total]);
      }
      return shown;
    }));
    expect({ views, asked }).toEqual({
      views: [["FundersError", undefined], ["FundersError", undefined], ["FundersListed", 3]],
      asked: Array.from({ length: 3 }, () => "/api/v1/payments/projects/slop/deposits"),
    });
  });

  it("a paused project shows its funders and no deposit control", async () => {
    const { stale: _stale, ...snapshot } = usdcSnapshot;
    const servedAt = new Date().toISOString();
    const asked: string[] = [];
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    answering = (path) => {
      asked.push(path);
      if (path === "/api/v1/project-session") return json({ session: null });
      if (path === `/api/v1/payments/projects/${lockProject.id}/vault`) return json({ projectId: lockProject.id, snapshots: [{ ...snapshot, freeBalance: "249999999", observedAt: servedAt }], staleAfterMs: 600_000, servedAt });
      if (path === `/api/v1/payments/projects/${lockProject.id}/deposits`) return json({ projectId: lockProject.id, deposits: [], total: 0, servedAt });
      return new Response(JSON.stringify({ error: "not_found", message: "Not found" }), { status: 404, headers: { "content-type": "application/json" } });
    };
    cleanups.push(() => {
      answering = undefined;
    });
    const route: Route = { kind: "Project", projectId: lockProject.id, cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" };
    const runtime: PageRuntime = pageRuntime(route);
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    cleanups.push(() => {
      root.unmount();
      void runtime.dispose();
    });
    await act(() => Promise.resolve(root.render(<EscrowFunding runtime={runtime} project={lockProject} listing={{ active: false, networkPays: () => true }} />)));
    const funders = () => document.querySelector<HTMLElement>('[aria-label="Funded by"]')?.textContent ?? "";
    await expect.poll(funders).toContain(noFundersText);
    await expect.poll(() => document.body.textContent ?? "").toContain(lessThanOneMonthText);
    expect({
      fund: [...document.querySelectorAll("button")].filter((button) => (button.textContent ?? "").startsWith("Fund this project")).length,
      disclosure: (document.body.textContent ?? "").includes(noRefundDisclosure),
      form: document.querySelector('[aria-label^="Fund this project"]'),
      deposits: asked.filter((path) => path === `/api/v1/payments/projects/${lockProject.id}/deposits`).length > 0,
    }).toEqual({ fund: 0, disclosure: false, form: null, deposits: true });
  });

  // spec/frontend/batchedDeposit.md, "Capabilities that require a wallet upgrade use the separate-signature path"
  it("a batched deposit and lock into a native-ETH vault sends the deposit with a value equal to its gross amount", async () => {
    const pledges: Pledges = new Map();
    const chain = fakeChain({ atomic: true, send: "mine", pledges, current });
    const runtime = cardRuntime({ owner, evm: nativeVault, solana: undefined });
    const gross = await runtime.runPromise(Effect.gen(function* () {
      announce("4c5d6e7f-8a9b-4cad-9e0f-3a4b5c6d7e8f", chain.provider);
      const connection = yield* evmCard;
      yield* readCard(rowOf(nativeVault, pledges, 10n * ether), 10n * ether, nowSeconds());
      yield* connectCard(connection);
      const review = yield* reviewCard(connection, 1, "2", "3", 1_000_000n);
      yield* sendCard(connection);
      return review.depositGross;
    }));
    const deposit = chain.mined.find((entry) => entry.input.startsWith(selector("deposit")));
    expect({ value: deposit?.value, batches: chain.seen.filter((method) => method === "wallet_sendCalls").length }).toEqual({ value: quantity(gross), batches: 1 });
  });
});

interface Asked {
  readonly method: string;
  readonly path: string;
  readonly query: string;
  readonly body: unknown;
}

function replying(replies: Array<{ readonly status?: number; readonly body: unknown }>) {
  const asked: Asked[] = [];
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const text = await request.text();
    asked.push({ method: request.method, path: url.pathname, query: url.search, body: text === "" ? undefined : JSON.parse(text) });
    const reply = replies.shift() ?? { status: 500, body: { error: "unexpected", message: "Unexpected" } };
    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200, headers: { "content-type": "application/json" } });
  };
  return { asked, fetch: Layer.succeed(FetchHttpClient.Fetch, fetch) };
}

// spec/frontend/ownerMonthly.md, "Story: Sign the owner's monthly transactions from a saved attempt"; spec/frontend/ownerMonthly.md, "Commitment, automatic-payment setting and reserve release each keep one recoverable attempt"; spec/settlement/reserveRelease.md, "Current authority and fresh complete wrong-total evidence permit approval"; spec/settlement/reserveRelease.md, "Finalized release returns the whole untouched reserve"
describe("Owner monthly transactions", () => {
  it("a held reserve says why and opens nothing, an approved one is reviewed, and its saved release clears only when the server finds it finalized", async () => {
    const vault = "0x5e1f0000000000000000000000000000000000aa";
    const ready = {
      status: "ready",
      family: "evm",
      request: { projectId: "slop", period: frozenMonth.period, network: "base-mainnet", manifestSha256: frozenMonth.manifestSha256 },
      vault,
      signatureHex: "11".repeat(65),
      transaction: { from: "0x0000000000000000000000000000000000000b0b", to: vault, data: "0x01", value: "0" },
      terms: { allocationDigest: hash("1"), allocationRoot: hash("2"), root: hash("3"), expectedRemaining: "0", releasedGross: "120000000" },
      planId: "b".repeat(64),
    };
    const { asked, fetch } = replying([{ body: frozenMonth }, { body: { status: "held", reason: "no-wrong-sum-fault" } }, { body: ready }, { body: { status: "pending" } }, { body: { status: "finalized" } }]);
    const runtime = ManagedRuntime.make(Layer.provide(awardsServices(lockProject, frozenMonth.period), fetch));
    cleanups.push(() => void runtime.dispose());
    const result = await runtime.runPromise(Effect.gen(function* () {
      const { monthly } = yield* AwardsDesk;
      yield* followAwards(actor, String(actor));
      const held = yield* reviewRelease();
      const approved = yield* reviewRelease();
      const plan = { kind: "evmRelease" as const, planId: ready.planId, call: { kind: "evmCall" as const, from: "0x0000000000000000000000000000000000000b0b", chainId: quantity(BigInt(chainId)), to: vault, data: "0x01", value: "0x0" } };
      yield* monthly.submit("Release", (beforePrompt) => Effect.as(beforePrompt(plan), hash("e")));
      const pending = yield* checkSavedRelease();
      const pendingPhase = (yield* monthly.machine.get()).release.phase;
      const kept = sessionStorage.length > 0;
      const finalized = yield* checkSavedRelease();
      return { held, approved: approved.kind, pending: [pending.status, pendingPhase, kept], finalized: [finalized.status, (yield* monthly.machine.get()).release.phase] };
    }));
    expect({ ...result, checks: asked.slice(3).map((entry) => entry.body) }).toEqual({
      held: { kind: "held", message: "Total correct. Nothing to release." },
      approved: "ready",
      pending: ["pending", "Sent", true],
      finalized: ["finalized", "Done"],
      checks: Array.from({ length: 2 }, () => ({ network: "base-mainnet", manifestSha256: frozenMonth.manifestSha256, planId: ready.planId, transactionId: hash("e") })),
    });
  });

  // spec/frontend/ownerMonthly.md, "Commitment, automatic-payment setting and reserve release each keep one recoverable attempt"
  it("a release the wallet sends while browser storage refuses to record its hash comes back with the hash marked not kept", async () => {
    const deployment = deploymentOf(frozenMonth.deployment);
    const period = parsePeriod(frozenMonth.period);
    if (deployment === undefined || period === undefined) throw new Error("the frozen month names its vault and period");
    const signatureHex = "11".repeat(65);
    const terms = { allocationDigest: hash("1"), allocationRoot: hash("2"), root: hash("3"), expectedRemaining: "0", releasedGross: "120000000" };
    const ready = {
      status: "ready",
      family: "evm",
      request: { projectId: "slop", period: frozenMonth.period, network: "base-mainnet", manifestSha256: frozenMonth.manifestSha256 },
      vault: deployment.vault,
      signatureHex,
      transaction: { from: owner, to: deployment.vault, data: releaseMonthlyReserveCalldata(period, { expectedRemaining: 0n, releasedGross: 120_000_000n }, `0x${signatureHex}`), value: "0" },
      terms,
      planId: "c".repeat(64),
    };
    const { asked, fetch } = replying([{ body: { ...frozenMonth, deployment: { ...deployment, owner } } }, { body: ready }, { body: ready }]);
    const chain = fakeChain({ atomic: false, send: "mine" });
    const runtime = ManagedRuntime.make(Layer.provide(awardsServices(lockProject, frozenMonth.period), fetch));
    cleanups.push(() => void runtime.dispose());
    const sent = await runtime.runPromise(Effect.gen(function* () {
      announce("6d7e8f9a-0b1c-4d2e-8f3a-5b6c7d8e9f0a", storageFailsOnSend(chain.provider));
      yield* followAwards(actor, String(actor));
      const reviewed = yield* reviewRelease();
      if (reviewed.kind !== "ready") throw new Error("the release was held");
      const connection = yield* connectReleaseOwner(yield* ownerWalletId);
      return yield* sendRelease(connection, reviewed.ready);
    }));
    expect({ ...sent, mined: chain.mined.map((entry) => [entry.to, entry.input]), requests: asked.length }).toEqual({
      hash: chain.mined[0]?.hash,
      kept: false,
      mined: [[deployment.vault, ready.transaction.data]],
      requests: 3,
    });
  });

  // spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission"; spec/settlement/ownerTransactions.md, "Only the exact finalized submitted transaction completes the request"
  it("pre-cutover reserve release and autopay resume as owner attempts and clear finalized", async () => {
    const deployment = deploymentOf(frozenMonth.deployment);
    if (deployment === undefined) throw new Error("the frozen month names its vault");
    const releaseKey = `slop:monthly-release:v1:${lockProject.id}:${frozenMonth.period}:${deployment.network}`;
    const planId = "d".repeat(64);
    sessionStorage.setItem(releaseKey, JSON.stringify({ attemptId: "0f8fad5b-d9cb-469f-a165-70867728950e", planId, hash: hash("e") }));
    const { asked, fetch } = replying([{ body: frozenMonth }, { body: { status: "finalized" } }]);
    const awards = ManagedRuntime.make(Layer.provide(awardsServices(lockProject, frozenMonth.period), fetch));
    cleanups.push(() => void awards.dispose());
    const release = await awards.runPromise(Effect.gen(function* () {
      const { monthly } = yield* AwardsDesk;
      yield* followAwards(actor, String(actor));
      const resumed = (yield* monthly.machine.get()).release;
      const checked = yield* checkSavedRelease();
      return { resumed: [resumed.phase, resumed.slotOwner, resumed.slot.hash], checked: [checked.status, (yield* monthly.machine.get()).release.phase], kept: sessionStorage.getItem(releaseKey) };
    }));

    const cap = 250_000_000n;
    const chain = fakeChain({ atomic: false, send: "mine" });
    const settingHash = chain.mineCall({ to: nativeVault.vault, data: setMonthlyCommitmentCalldata(cap, true) });
    chain.finalize();
    const vaultDeployment: FundingDeployment = { network: "base-mainnet", vault: nativeVault.vault, asset: nativeVault.asset, owner };
    const settingKey = `slop:vault-monthly:v1:${vaultDeployment.network}:${vaultDeployment.vault}`;
    sessionStorage.setItem(settingKey, JSON.stringify({ version: 1, attemptId: "7c9e6679-7425-40de-944b-e07fc1f90ae7", wallet: account.address, cap: String(cap), enabled: true, decimals: 18, hash: settingHash, hashSource: "wallet" }));
    const vault = ManagedRuntime.make(vaultServices(lockProject, vaultDeployment, frozenMonth.period));
    cleanups.push(() => void vault.dispose());
    const setting = await vault.runPromise(Effect.gen(function* () {
      announce("8e9f0a1b-2c3d-4e4f-9a5b-6c7d8e9f0a1b", chain.provider);
      const { monthly } = yield* VaultDesk;
      const resumed = (yield* monthly.follow(actor, String(actor), false)).setting;
      const connection = yield* connectWallet(yield* ownerWalletId, false);
      const checked = yield* checkSetting(connection);
      return { resumed: [resumed.phase, resumed.slotOwner, resumed.slot.hash], checked, phase: (yield* monthly.machine.get()).setting.phase, kept: sessionStorage.getItem(settingKey) };
    }));

    const rewardAsset = { network: "base", address: vaultDeployment.asset, decimals: 18 };
    expect({
      release,
      setting,
      checks: asked.slice(1).map((entry) => entry.body),
      prompts: chain.seen.filter((method) => method === "eth_sendTransaction" || method === "wallet_sendCalls").length,
      pinnedCaps: [
        vaultMonthlyCap({ kind: "monthly-pool", chain: "base", monthlyCapMinor: "250000000", cycleCaps: [{ cycleId: "2026-11", monthlyCapMinor: "500000000" }, { cycleId: "2026-09", monthlyCapMinor: "900000000" }], asset: rewardAsset }, vaultDeployment, 18, Date.parse("2026-11-15T00:00:00Z")),
        vaultMonthlyCap({ kind: "monthly-pool", chain: "base", monthlyCapMinor: "0", cycleCaps: [{ cycleId: "2026-11", monthlyCapMinor: "400000000" }], asset: rewardAsset }, vaultDeployment, 18, Date.parse("2026-12-03T23:59:59Z")),
        vaultMonthlyCap({ kind: "monthly-pool", chain: "base", monthlyCapMinor: "0", cycleCaps: [{ cycleId: "2026-11", monthlyCapMinor: "400000000" }], asset: rewardAsset }, vaultDeployment, 18, Date.parse("2026-12-04T00:00:00Z")),
      vaultMonthlyCap({ kind: "monthly-pool", chain: "base", monthlyCapMinor: "0", cycleCaps: [{ cycleId: "2026-11", monthlyCapMinor: "400000000" }], asset: rewardAsset }, vaultDeployment, 18, Date.parse("2027-01-04T00:00:00Z")),
      ],
    }).toEqual({
      release: { resumed: ["Sent", actor, hash("e")], checked: ["finalized", "Done"], kept: null },
      setting: { resumed: ["Sent", actor, settingHash], checked: { status: "finalized", enabled: true, hash: settingHash }, phase: "Done", kept: null },
      checks: [{ network: deployment.network, manifestSha256: frozenMonth.manifestSha256, planId, transactionId: hash("e") }],
      prompts: 0,
      pinnedCaps: [{ kind: "cap", cap: 500_000_000n }, { kind: "cap", cap: 400_000_000n }, { kind: "cap", cap: 400_000_000n }, { kind: "cap", cap: 0n }],
    });
  });
});

// spec/frontend/ownerMonthly.md, "An October award batch preserves every reviewed source and requires an exact finalized receipt"
describe("Slop October Base owner batch", () => {
  const awards = [
    { githubUserId: "101", login: "one", sourceDigest: "a".repeat(64), gross: "333333", fee: "6667", net: "326666" },
    { githubUserId: "102", login: "two", sourceDigest: "b".repeat(64), gross: "250001", fee: "5001", net: "245000" },
  ];
  const month: MonthlyOwnerView = {
    projectId: "slopdotcash", period: "2026-10", manifestSha256: "c".repeat(64), automatic: false,
    canManage: true, cutoffAt: null, deployment: { network: "base-mainnet", vault: tokenVault.vault, asset: tokenVault.asset, owner },
    asset: null, proposal: null, awardReservationBatch: { revision: 14, awards },
    run: { trigger: "owner", frozenAt: "2026-12-01T00:00:00.000Z", snapshotSha256: "d".repeat(64), totalGrossBase: "583334",
      network: "base-mainnet", vault: tokenVault.vault, funded: true, awards: awards.map((award) => ({ githubUserId: award.githubUserId, login: award.login,
        grossBase: award.gross, feeBase: award.fee, netBase: award.net, state: "awaiting-reservation" })) },
  };
  const project: FundingProject = { ...lockProject, id: month.projectId, slug: month.projectId };
  const slotKeys = { commitment: commitmentKey(month.projectId, month.period), setting: "october-batch-setting", release: "october-batch-release" };

  it("shows the exact Base USDC totals and both reviewed contributors before opening the wallet", async () => {
    const chain = fakeChain({ atomic: true, send: "mine", awardProxy: true });
    const deployment = { network: tokenVault.network, vault: tokenVault.vault, asset: tokenVault.asset, owner,
      codeSha256, factory, factoryCodeSha256: codeSha256, registrar, feeRecipient, bindingDelaySeconds: "0",
      evmUpgrade: { vaultImplementation: factoryImplementation, vaultImplementationCodeSha256: codeSha256,
        factoryImplementation, factoryImplementationCodeSha256: codeSha256 } };
    const { fetch } = replying([{ body: { ...month, deployment } }, { body: { ...month, deployment } }]);
    const runtime = ManagedRuntime.make(Layer.provide(awardsServices(project, month.period), fetch));
    await runtime.runPromise(followAwards(actor, String(actor)));
    const container = document.body.appendChild(document.createElement("div"));
    const root = createRoot(container);
    cleanups.push(() => { void act(() => root.unmount()); void runtime.dispose(); });
    const button = (label: string) => [...container.querySelectorAll("button")].find((entry) => entry.textContent?.trim() === label);
    await act(() => Promise.resolve(root.render(<OwnerCommitment runtime={runtime} account={actor} network={tokenVault.network}
      vault={tokenVault.vault} family="evm" githubUserId="101" login="one" batchCount={2} onFinalized={() => undefined} />)));
    await act(() => Promise.resolve(announce("ad15b574-1e2f-4a3b-8405-6d7e8f9a0b1c", chain.provider)));
    await expect.poll(() => button("Connect Owner wallet") !== undefined).toBe(true);
    await act(() => Promise.resolve(button("Connect Owner wallet")?.click()));
    await expect.poll(() => button("Review October award group") !== undefined).toBe(true);
    await act(() => Promise.resolve(button("Review October award group")?.click()));
    await expect.poll(() => container.textContent ?? "").toContain("0.583334 gross · 0.011668 fee · 0.571666 net");
    expect(container.textContent).toContain("USDC");
    await act(() => Promise.resolve(button("Reviewed recipients")?.click()));
    await expect.poll(() => container.textContent ?? "").toContain("one · 0.333333 gross · 0.006667 fee");
    expect(container.textContent).toContain("two · 0.250001 gross · 0.005001 fee");
    expect(button("Review")).toBeDefined();
    expect(button("Reserve group in wallet")).toBeDefined();
    expect(chain.seen).not.toContain("wallet_sendCalls");
  });

  it.each(["complete", "partial", "malformed-status"] as const)("recovers one submitted %s atomic batch after reload", async (awardBatch) => {
    const chain = fakeChain({ atomic: true, send: "mine", awardBatch });
    const runtime = started();
    const sent = await runtime.runPromise(Effect.gen(function* () {
      announce("5a6b7c8d-9e0f-4a1b-8203-4d5e6f7a8b9c", chain.provider);
      const connection = yield* connected;
      const page = yield* ownerMonthlyPage(sessionSlots(), slotKeys, month.projectId, month.period);
      yield* page.follow(actor, String(actor), true);
      yield* page.review("Commitment");
      const review = yield* reviewEvmAwardBatch(connection, tokenVault, month, 2);
      const reference = yield* page.submit("Commitment", (before) => sendEvmAwardBatch(connection, tokenVault, review, before));
      return { reference, gross: review.gross, fee: review.fee, net: review.net };
    }));
    const { asked, fetch } = replying([{ body: { ...month, awardReservationBatch: undefined, run: { ...month.run, awards: month.run?.awards.map((row) => ({ ...row, state: "reserved" })) } } }]);
    const reopened = ManagedRuntime.make(Layer.provide(awardsServices(project, month.period), fetch));
    cleanups.push(() => void reopened.dispose());
    const result = await reopened.runPromise(Effect.gen(function* () {
      announce("5a6b7c8d-9e0f-4a1b-8203-4d5e6f7a8b9c", chain.provider);
      const { monthly } = yield* AwardsDesk;
      yield* followAwards(actor, String(actor));
      const saved = yield* monthly.saved("Commitment");
      const connection = yield* connectOwner(yield* ownerWalletId);
      const before = yield* checkCommitment(connection);
      chain.finalize();
      const after = yield* checkCommitment(connection);
      return { before: before.status, after: after.status, kept: saved.plan?.kind === "evmAwardBatch" && saved.attempt.hash === sent.reference,
        phase: (yield* monthly.machine.get()).commitment.phase };
    }));
    expect({ ...result, gross: sent.gross, fee: sent.fee, net: sent.net }).toEqual({ gross: "583334", fee: "11668", net: "571666", before: "pending",
      after: awardBatch === "complete" ? "finalized" : "pending", kept: true, phase: awardBatch === "complete" ? "Done" : "Sent" });
    expect(asked.map((entry) => [entry.method, entry.path])).toEqual([["GET", `/api/v1/payments/projects/${project.id}/monthly/${month.period}`]]);
    expect(chain.seen.filter((method) => method === "wallet_sendCalls")).toHaveLength(1);
    expect(chain.seen).not.toContain("eth_sendTransaction");
  });

  it("rejects substituted calldata before saving or requesting an atomic batch", async () => {
    const chain = fakeChain({ atomic: true, send: "mine" });
    const runtime = started();
    const status = await runtime.runPromise(Effect.gen(function* () {
      announce("a88b9c0d-1e2f-4a3b-8405-6d7e8f9a0b1c", chain.provider);
      const connection = yield* connected;
      const shown = yield* reviewEvmAwardBatch(connection, tokenVault, month, 2);
      const swapped = { ...shown, calls: [...shown.calls].reverse() };
      return yield* Effect.match(sendEvmAwardBatch(connection, tokenVault, swapped, () => Effect.die(new Error("the altered request reached the wallet"))), {
        onFailure: (failure) => failure.message,
        onSuccess: (reference) => reference,
      });
    }));
    expect(status).toBe(batchAwardMessages.changed);
    expect(chain.seen).not.toContain("wallet_sendCalls");
  });

  it.each([{ atomic: true, free: 300_000n }, { atomic: false, free: 3_000_000n }])("keeps the wallet untouched when the exact group is unavailable (%o)", async ({ atomic, free }) => {
    const chain = fakeChain({ atomic, send: "mine", free });
    const runtime = started();
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce("6a7b8c9d-0e1f-4a2b-8304-5d6e7f8a9b0c", chain.provider);
      const connection = yield* connected;
      const group = yield* Effect.exit(reviewEvmAwardBatch(connection, tokenVault, month, 2));
      const size = yield* Effect.exit(reviewEvmAwardBatch(connection, tokenVault, month, 76));
      return { group: Exit.isFailure(group), size: Exit.isFailure(size) };
    }));
    expect(result).toEqual({ group: true, size: true });
    expect(chain.seen).not.toContain("wallet_sendCalls");
    expect(chain.seen).not.toContain("eth_sendTransaction");
  });

  it("clears only the unsent attempt when the wallet rejects the batch capacity", async () => {
    const chain = fakeChain({ atomic: true, send: "mine", batchRefusal: () => Object.assign(new Error("Bundle too large"), { code: 5740 }) });
    const runtime = started();
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce("7a8b9c0d-1e2f-4a3b-8405-6d7e8f9a0b1c", chain.provider);
      const connection = yield* connected;
      const page = yield* ownerMonthlyPage(sessionSlots(), slotKeys, month.projectId, month.period);
      yield* page.follow(actor, String(actor), true);
      yield* page.review("Commitment");
      const review = yield* reviewEvmAwardBatch(connection, tokenVault, month, 2);
      const outcome = yield* Effect.exit(page.submit("Commitment", (before) => sendEvmAwardBatch(connection, tokenVault, review, before)));
      const saved = yield* page.saved("Commitment");
      return { failure: Exit.isFailure(outcome), phase: (yield* page.machine.get()).commitment.phase, pending: saved.attempt.identity };
    }));
    expect(result).toEqual({ failure: true, phase: "Reviewed", pending: "" });
    expect(chain.seen.filter((method) => method === "wallet_sendCalls")).toHaveLength(1);
    expect(chain.seen).not.toContain("eth_sendTransaction");
  });
});

// spec/frontend/ownerMonthly.md, "Story: Read the private bounty vault's funds under current authority"; spec/frontend/ownerMonthly.md, "The funds view is loading, error or ready for the current owner only"; spec/security/program.md, "Funding state comes only from a fresh finalized bounty-vault snapshot"
describe("Read the private bounty vault's funds under current authority", () => {
  it("a failed private read shows an error and no balance, and the next read shows the finalized snapshot's funds to the current owner", async () => {
    const funds = { currency: "USDC", decimals: 6, network: "base", freeMinor: "5000000", snapshotAt: "2026-11-20T12:00:00.000Z", availableMinor: "5000000", assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", deploymentNetwork: "base-mainnet" };
    const { asked, fetch } = replying([{ status: 503, body: { error: "unavailable", message: "Unavailable" } }, { body: { revision: 3, canSetup: true, networks: ["base-mainnet"], funds } }]);
    const runtime = ManagedRuntime.make(Layer.provide(bountyFundsServices("slop"), fetch));
    cleanups.push(() => void runtime.dispose());
    const reads = await runtime.runPromise(Effect.gen(function* () {
      const machine = yield* MonthlyMachine;
      const failed = yield* readBountyFunds(actor, String(actor));
      const failedState = (yield* machine.get()).funds;
      const ready = yield* readBountyFunds(actor, String(actor));
      return [[failed, failedState], [ready, (yield* machine.get()).funds]];
    }));
    expect({ reads, asked: asked.map((entry) => `${entry.path}${entry.query}`) }).toEqual({
      reads: [[undefined, "FundsError"], [{ canSetup: true, funds }, "FundsReady"]],
      asked: Array.from({ length: 2 }, () => "/api/v1/project-vaults/slop?purpose=security-bounty"),
    });
  });
});

// spec/frontend/ownerVault.md, "Story: Create and register the vault without asking the wallet twice"; spec/frontend/provisionalVault.md, "Reviewed identity and current chain evidence govern the form"; spec/frontend/ownerVault.md, "Only a finalized matching result registers or counts, and a refusal or failed read keeps the saved request"
describe("Vault setup review", () => {
  it("mismatched factory call refused, matching saved before wallet, registers finalized", async () => {
    const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
    const creation = creationOf({ owner, projectDigest: registryProjectDigest("slop"), asset: usdc, bounty: false, monthlyCap: 250_000_000n, automatic: true });
    if (creation === undefined) throw new Error("no creation");
    const review = { payoutPolicy: "ordinary", family: "evm", network: "base-mainnet", owner, asset: usdc, cap: "250000000", capDisplay: "250 USDC", automatic: true, chainId: "8453", existingVault: null, transaction: { from: owner, to: factory, data: createVaultCalldata(creation), value: "0x0" } };
    const { asked, fetch } = replying([
      { body: { review: { ...review, transaction: { ...review.transaction, data: "0x00" } } } },
      { body: { review } },
      { body: { status: "pending" } },
      { body: { status: "registered", deployment: {}, project: {}, revision: 2, notice: "Vault registered." } },
    ]);
    const terms = { projectId: "slop", purpose: "ordinary" as const, rewardAsset: undefined, rewardDecimals: undefined, monthlyCapMinor: "250000000", monthlyCapDisplay: "250 USDC" };
    const runtime = ManagedRuntime.make(Layer.provide(setupServices(terms), fetch));
    cleanups.push(() => void runtime.dispose());
    const options = { revision: 7, networks: ["base-mainnet"], claims: [{ chain: "base" as const, claimId: "c1", address: owner, authorized: true, firstAuthorizedAt: null }] };
    const result = await runtime.runPromise(Effect.gen(function* () {
      const { page, key } = yield* SetupDesk;
      yield* page.follow(actor);
      const refused = yield* Effect.match(reviewCreation(options, "base-mainnet", true, owner), { onFailure: (error) => error.message, onSuccess: () => "accepted" });
      const checked = yield* reviewCreation(options, "base-mainnet", true, owner);
      const plan = { kind: "vaultCreation" as const, network: "base-mainnet", claimId: "c1", automatic: true, payoutPolicy: "ordinary" as const, expectedRevision: 7, owner, asset: usdc, capDisplay: "250 USDC" };
      let savedBeforePrompt = false;
      yield* page.submit("Creation", (beforePrompt) => Effect.as(Effect.tap(beforePrompt(plan), () => Effect.sync(() => { savedBeforePrompt = sessionStorage.getItem(key) !== null; })), hash("c")));
      const pending = yield* checkRegistration();
      const registered = yield* checkRegistration();
      return { refused, existing: checked.review.existingVault, savedBeforePrompt, pending: [pending.registration?.kind, pending.state.creation.phase], registered: [registered.registration, registered.state.creation.phase, sessionStorage.getItem(key)] };
    }));
    expect({ ...result, register: asked.slice(2).map((entry) => entry.body) }).toEqual({
      refused: "Vault request mismatch. Reload and review again.",
      existing: null,
      savedBeforePrompt: true,
      pending: ["pending", "Sent"],
      registered: [{ kind: "registered", notice: "Vault registered.", revision: 2 }, "Done", null],
      register: Array.from({ length: 2 }, () => ({ step: "register", expectedRevision: 7, network: "base-mainnet", claimId: "c1", automatic: true, payoutPolicy: "ordinary", transactionId: hash("c") })),
    });
  });

  const usdc = tokenVault.asset;
  const developmentCreation = (transaction: string) => JSON.stringify({ version: 1, input: { network: "base-mainnet", claimId: "c1", automatic: true, expectedRevision: 7 }, review: { owner, asset: usdc, capDisplay: "250 USDC", payoutPolicy: "ordinary" }, hash: transaction });
  const registerBody = { step: "register", expectedRevision: 7, network: "base-mainnet", claimId: "c1", automatic: true, payoutPolicy: "ordinary", transactionId: hash("c") };

  // spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission"
  it("a creation request development saved before the cut-over resumes as the signed-in owner's pending creation and registers from its hash without asking the wallet", async () => {
    const terms = setupTerms("legacy-setup");
    const key = setupKey(terms.projectId, terms.purpose);
    sessionStorage.setItem(key, developmentCreation(hash("c")));
    const { asked, fetch } = replying([{ body: { status: "registered", deployment: {}, project: {}, revision: 2, notice: "Vault registered." } }]);
    const runtime = ManagedRuntime.make(Layer.provide(setupServices(terms), fetch));
    cleanups.push(() => void runtime.dispose());
    const result = await runtime.runPromise(Effect.gen(function* () {
      const { page } = yield* SetupDesk;
      const resumed = yield* page.follow(actor);
      const plan = yield* savedCreation();
      const registered = yield* checkRegistration();
      return { resumed: [resumed.creation.phase, resumed.creation.slotOwner, resumed.creation.slot.hash], plan: [plan?.network, plan?.owner, plan?.asset, plan?.expectedRevision], registered: [registered.registration, registered.state.creation.phase, sessionStorage.getItem(key)] };
    }));
    expect({ ...result, register: asked.map((entry) => entry.body) }).toEqual({
      resumed: ["Sent", actor, hash("c")],
      plan: ["base-mainnet", owner, usdc, 7],
      registered: [{ kind: "registered", notice: "Vault registered.", revision: 2 }, "Done", null],
      register: [registerBody],
    });
  });

  // spec/frontend/ownerVault.md, "A flow sends only after storage saves its attempt"; spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission"
  it("a creation the wallet sends while browser storage refuses to record its hash is reported as sent but not kept in storage", async () => {
    const creation = creationOf({ owner, projectDigest: registryProjectDigest("kept-setup"), asset: usdc, bounty: false, monthlyCap: 250_000_000n, automatic: true });
    if (creation === undefined) throw new Error("no creation");
    const review = { payoutPolicy: "ordinary", family: "evm", network: "base-mainnet", owner, asset: usdc, cap: "250000000", capDisplay: "250 USDC", automatic: true, chainId: "8453", existingVault: null, transaction: { from: owner, to: factory, data: createVaultCalldata(creation), value: "0x0" } };
    const { fetch } = replying([{ body: { review } }, { body: { review } }]);
    const chain = fakeChain({ atomic: false, send: "mine" });
    const runtime = ManagedRuntime.make(Layer.provide(setupServices(setupTerms("kept-setup")), fetch));
    cleanups.push(() => void runtime.dispose());
    const options = { revision: 7, networks: ["base-mainnet"], claims: [{ chain: "base" as const, claimId: "c1", address: owner, authorized: true, firstAuthorizedAt: null }] };
    const sent = await runtime.runPromise(Effect.gen(function* () {
      announce("7e8f9a0b-1c2d-4e3f-9a4b-6c7d8e9f0a1b", storageFailsOnSend(chain.provider));
      const { page } = yield* SetupDesk;
      yield* page.follow(actor);
      const connection = yield* connectSetupWallet(yield* ownerWalletId, "base-mainnet");
      const shown = yield* reviewCreation(options, "base-mainnet", true, owner);
      return yield* createVault(connection, shown);
    }));
    expect({ ...sent, mined: chain.mined.map((entry) => [entry.to, entry.input]) }).toEqual({ hash: chain.mined[0]?.hash, kept: "storage", mined: [[factory, createVaultCalldata(creation)]] });
  });

  // spec/frontend/fundPool.md, "A vault creation stops before the wallet opens when the wallet cannot pay the network fee"
  it("a wallet that cannot pay the network fee is told before its creation prompt opens, and an unread balance stops nothing", async () => {
    const creation = creationOf({ owner, projectDigest: registryProjectDigest("fee-setup"), asset: usdc, bounty: false, monthlyCap: 250_000_000n, automatic: true });
    if (creation === undefined) throw new Error("no creation");
    const review = { payoutPolicy: "ordinary", family: "evm", network: "base-mainnet", owner, asset: usdc, cap: "250000000", capDisplay: "250 USDC", automatic: true, chainId: "8453", existingVault: null, transaction: { from: owner, to: factory, data: createVaultCalldata(creation), value: "0x0" } };
    const options = { revision: 7, networks: ["base-mainnet"], claims: [{ chain: "base" as const, claimId: "c1", address: owner, authorized: true, firstAuthorizedAt: null }] };
    const attempt = async (uuid: string, quantities: Readonly<Record<string, unknown>>, away?: "switches" | "refuses") => {
      sessionStorage.clear();
      const { fetch } = replying([{ body: { review } }, { body: { review } }]);
      const chain = fakeChain({ atomic: false, send: "mine" });
      let elsewhere = false;
      const provider = {
        ...chain.provider,
        request: (asked: { readonly method: string }) => {
          if (elsewhere && asked.method === "eth_chainId") return Promise.resolve("0x1");
          if (elsewhere && asked.method === "eth_getBalance") return Promise.resolve("0x0");
          if (elsewhere && asked.method === "wallet_switchEthereumChain") {
            if (away === "refuses") return Promise.reject(Object.assign(new Error("Unrecognized chain ID"), { code: 4902 }));
            elsewhere = false;
            return Promise.resolve(null);
          }
          return asked.method in quantities ? Promise.resolve(quantities[asked.method]) : chain.provider.request(asked);
        },
      };
      const runtime = ManagedRuntime.make(Layer.provide(setupServices(setupTerms("fee-setup")), fetch));
      cleanups.push(() => void runtime.dispose());
      const message = await runtime.runPromise(Effect.gen(function* () {
        announce(uuid, provider);
        const { page } = yield* SetupDesk;
        yield* page.follow(actor);
        const connection = yield* connectSetupWallet(yield* ownerWalletId, "base-mainnet");
        const shown = yield* reviewCreation(options, "base-mainnet", true, owner);
        elsewhere = away !== undefined;
        return yield* Effect.match(createVault(connection, shown), { onFailure: (failure) => failure.message, onSuccess: () => "sent" });
      }));
      return [message, chain.mined.length, sessionStorage.getItem(setupKey("fee-setup", "ordinary")) !== null];
    };
    const short = "This wallet needs about $1 of ETH on Base for the one-time network fee.";
    const offChain = "Your wallet could not switch to Base (chain id 8453). Add or turn on that network in your wallet, then review again.";
    const enough = { eth_getBalance: "0x65", eth_estimateGas: "0x65", eth_gasPrice: "0x1" };
    expect({
      empty: await attempt("2a0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0a01", { eth_getBalance: "0x0" }),
      short: await attempt("2a0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0a02", { eth_getBalance: "0x64", eth_estimateGas: "0x65", eth_gasPrice: "0x1" }),
      enough: await attempt("2a0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0a03", { eth_getBalance: "0x65", eth_estimateGas: "0x65", eth_gasPrice: "0x1" }),
      unread: await attempt("2a0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0a04", { eth_getBalance: null, eth_estimateGas: "0x65", eth_gasPrice: "0x1" }),
      emptyElsewhere: await attempt("2a0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0a05", enough, "switches"),
      staysElsewhere: await attempt("2a0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0a06", enough, "refuses"),
    }).toEqual({ empty: [short, 0, false], short: [short, 0, false], enough: ["sent", 1, true], unread: ["sent", 1, true], emptyElsewhere: ["sent", 1, true], staysElsewhere: [offChain, 0, false] });
  });

  // spec/frontend/provisionalVault.md, "Reviewed identity and current chain evidence govern the form"; spec/frontend/provisionalVault.md, "Only the owner opens the provisional token deposit prompt, after storage saves its attempt"
  it("a pending creation whose registration answer names the included vault shows the provisional deposit form under it", async () => {
    const terms = setupTerms("provisional-setup");
    sessionStorage.setItem(setupKey(terms.projectId, terms.purpose), developmentCreation(hash("c")));
    const provisional = { network: "base-mainnet", vault: tokenVault.vault, owner, asset: usdc, deploymentTransaction: hash("c") };
    const asked: Array<readonly [string, string]> = [];
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    answering = (path, method) => {
      asked.push([method, path]);
      if (path === `/api/v1/project-vaults/${terms.projectId}`) return json(method === "POST" ? { status: "pending", provisional } : { revision: 7, networks: ["base-mainnet"] });
      if (path === "/api/v1/payments/me") return json({ githubUserId: String(actor), wallets: [{ chain: "base", claimId: "c1", address: owner, authorized: true, firstAuthorizedAt: null }], payments: [], monthlyAwards: [], balances: [], directTransfers: [], walletObservations: [] });
      return new Response(JSON.stringify({ error: "not_found", message: "Not found" }), { status: 404, headers: { "content-type": "application/json" } });
    };
    cleanups.push(() => {
      answering = undefined;
    });
    const project: FundingProject = { id: terms.projectId, slug: terms.projectId, reward: { kind: "monthly-pool", monthlyCapMinor: terms.monthlyCapMinor, monthlyCapDisplay: terms.monthlyCapDisplay }, escrow: { chain: "base", deployments: [] } };
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    cleanups.push(() => root.unmount());
    await act(() => Promise.resolve(root.render(<OwnerVaultSetup project={project} account={actor} githubId={String(actor)} loginHref="/login" onRegistered={() => undefined} suggested={[{ label: "1 month", amount: "1000" }, { label: "3 months", amount: "3000" }]} />)));
    const form = () => document.querySelector<HTMLElement>('[aria-label^="Fund this project ·"]');
    await expect.poll(() => form()?.textContent ?? "", { timeout: 20_000 }).toContain("Money sent straight to the vault's address does not count.");
    expect(asked.filter(([method]) => method === "POST")).toContainEqual(["POST", `/api/v1/project-vaults/${terms.projectId}`]);
    act(() => announce("1f0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0a06", signingWallet(), "Provisional wallet"));
    const connect = () => [...(form()?.querySelectorAll("button") ?? [])].find((button) => button.textContent?.trim() === "Connect Provisional wallet");
    await expect.poll(() => connect()?.disabled, { timeout: 20_000 }).toBe(false);
    await act(() => Promise.resolve(connect()?.click()));
    const amount = () => form()?.querySelector<HTMLInputElement>("input[inputmode=decimal]")?.value;
    await expect.poll(amount, { timeout: 20_000 }).toBe("1000");
    await act(() => Promise.resolve([...(form()?.querySelectorAll("label") ?? [])].find((label) => label.textContent === "3 months")?.click()));
    expect(amount()).toBe("3000");
  });

  type SavedClaim = { readonly chain: string; readonly claimId: string; readonly address: string; readonly authorized: boolean; readonly firstAuthorizedAt: null };
  const savedClaim = (chain: string, address: string): SavedClaim => ({ chain, claimId: `saved-${chain}`, address, authorized: true, firstAuthorizedAt: null });
  const elsewhere = "0x00000000000000000000000000000000000000e1";

  async function setupDeposit(id: string, chain: ReturnType<typeof fakeChain>, props: Partial<ComponentProps<typeof OwnerVaultSetup>> = {}) {
    const creation = chain.mineCreation();
    const terms = setupTerms(id);
    sessionStorage.setItem(setupKey(terms.projectId, terms.purpose), developmentCreation(creation));
    const provisional = { network: "base-mainnet", vault: tokenVault.vault, owner, asset: usdc, deploymentTransaction: creation };
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    answering = (path, method) => {
      if (path === `/api/v1/project-vaults/${terms.projectId}`) return json(method === "POST" ? { status: "pending", provisional } : { revision: 7, networks: ["base-mainnet"] });
      if (path === "/api/v1/payments/me") return json({ githubUserId: String(actor), wallets: [savedClaim("base", owner)], payments: [], monthlyAwards: [], balances: [], directTransfers: [], walletObservations: [] });
      return undefined;
    };
    cleanups.push(() => {
      answering = undefined;
    });
    const project: FundingProject = { id: terms.projectId, slug: terms.projectId, reward: { kind: "monthly-pool", monthlyCapMinor: terms.monthlyCapMinor, monthlyCapDisplay: terms.monthlyCapDisplay }, escrow: { chain: "base", deployments: [] } };
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    cleanups.push(() => root.unmount());
    await setupRuntime(terms).runPromise(Effect.gen(function* () {
      const page = yield* provisionalVault(sessionSlots(), provisionalKey, tokenVault, owner, actor);
      yield* page.reviewCreation("OrdinaryEvmToken", true);
      yield* Ref.set((yield* SetupDesk).provisional, { deployment: provisional, vault: tokenVault, page });
    }));
    await act(() => Promise.resolve(root.render(<OwnerVaultSetup project={project} account={actor} githubId={String(actor)} loginHref="/login" onRegistered={() => undefined} suggested={[{ label: "1 month", amount: "5" }]} {...props} />)));
    const form = () => document.querySelector<HTMLElement>('[aria-label^="Fund this project ·"]');
    const button = (label: string) => [...(form()?.querySelectorAll("button") ?? [])].find((entry) => entry.textContent?.trim() === label);
    const press = async (label: string) => {
      await expect.poll(() => button(label)?.disabled, { timeout: 20_000 }).toBe(false);
      await act(() => Promise.resolve(button(label)?.click()));
    };
    const text = () => form()?.textContent ?? "";
    act(() => announce(crypto.randomUUID(), chain.provider, `${id} wallet`));
    await press(`Connect ${id} wallet`);
    return { button, press, text };
  }

  // spec/frontend/ownerVault.md, "A deposit asks the wallet only while the vault holds no more than its review showed"; spec/frontend/fundPool.md, "A balance known to be old asks for nothing"
  it("the setup form's deposit stops when the vault received money, and tells the page once it is final", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", approved: true, free: 1_000_000n });
    const finals: unknown[] = [];
    const form = await setupDeposit("provisional-risen", chain, { onDepositFinal: (vault, free) => finals.push([vault.vault, free]) });
    await form.press("Review deposit");
    await expect.poll(() => form.button("Confirm deposit in wallet")?.disabled, { timeout: 20_000 }).toBe(false);
    chain.receive(5_000_000n);
    await form.press("Confirm deposit in wallet");
    await expect.poll(form.text, { timeout: 20_000 }).toContain("The vault received 5 USDC since you opened this. Check the amount again.");
    expect([form.button("Confirm deposit in wallet"), chain.seen.includes("eth_sendTransaction")]).toEqual([undefined, false]);
    await form.press("Review deposit");
    await form.press("Confirm deposit in wallet");
    await expect.poll(() => chain.mined.at(-1)?.input, { timeout: 20_000 }).toBe(depositCalldata(5_000_000n));
    chain.finalize();
    await expect.poll(() => finals, { timeout: 30_000 }).toEqual([[tokenVault.vault, undefined], [tokenVault.vault, 6_000_000n]]);
  });

  // spec/frontend/provisionalVault.md, "Story: Retain an uncertain deposit through replacement and finality"
  it("a deposit made on the setup form says it was sent, and then that it is verified", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", approved: true });
    const form = await setupDeposit("provisional-finished", chain);
    await form.press("Review deposit");
    await form.press("Confirm deposit in wallet");
    await expect.poll(form.text, { timeout: 20_000 }).toContain("Sent, no need to send it again");
    expect(form.button("Review deposit")).toBeUndefined();
    const sent = String(chain.mined.at(-1)?.hash);
    chain.finalize();
    await expect.poll(form.text, { timeout: 30_000 }).toContain(`Deposit verified on the finalized chain. ${sent}`);
    expect([form.text().includes("Sent, no need to send it again"), chain.mined.filter((entry) => entry.input === depositCalldata(5_000_000n)).length]).toEqual([false, 1]);
  });

  // spec/frontend/fundPool.md, "A deposit review opens only for the month and the balance the amount was made for"
  it("a month that turns while the setup form's review is open sends nothing", async () => {
    const chain = fakeChain({ atomic: false, send: "mine", approved: true, free: 1_000_000n });
    let outdated = 0;
    const form = await setupDeposit("provisional-month", chain, { counted: { free: 1_000_000n, period: periodContaining(nowSeconds()) }, onOutdated: () => (outdated += 1) });
    await form.press("Review deposit");
    await expect.poll(() => form.button("Confirm deposit in wallet")?.disabled, { timeout: 20_000 }).toBe(false);
    monthLater();
    await form.press("Confirm deposit in wallet");
    await expect.poll(() => outdated, { timeout: 20_000 }).toBe(1);
    expect([form.button("Confirm deposit in wallet"), chain.seen.includes("eth_sendTransaction")]).toEqual([undefined, false]);
  });

  function setupServer(projectId: string, network: string | ReadonlyArray<string>, saved: ReadonlyArray<SavedClaim>, verified: (address: string, message: string, signature: string) => Promise<boolean>) {
    const posted: string[] = [];
    const server = { posted, session: String(actor), wallets: [...saved] };
    const registered = new Map<string, { chain: string; address: string }>();
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    answering = async (path, method, sent) => {
      const body = (method === "POST" ? await new Response(sent).json() : {}) as Record<string, string>;
      if (method === "POST") posted.push([path.split("/").at(-1), body.chain ?? registered.get(body.claimId ?? "")?.chain].join(" "));
      if (path === `/api/v1/project-vaults/${projectId}`) return json({ revision: 7, networks: [network].flat() });
      if (path === "/api/v1/project-session") return json({ session: { githubId: server.session, githubLogin: "owner", admin: false } });
      if (path === "/api/v1/payments/me") return json({ githubUserId: String(actor), wallets: server.wallets, payments: [], monthlyAwards: [], balances: [], directTransfers: [], walletObservations: [] });
      const claim = registered.get(body.claimId ?? "");
      const message = `Slop payout wallet ${claim?.address} on ${claim?.chain}`;
      if (path.endsWith("/register")) {
        const claimId = `claim-${registered.size + 1}`;
        registered.set(claimId, { chain: body.chain ?? "", address: body.address ?? "" });
        return json({ claimId });
      }
      if (path.endsWith("/challenge")) return json({ challengeId: "challenge", message, address: claim?.address, chain: claim?.chain, expiresAt: "2026-12-24T12:10:00.000Z" });
      if (path.endsWith("/authorize")) return (await verified(claim?.address ?? "", message, body.signature ?? "")) ? json({ authorized: true }) : json({ error: "wallet_signature_required", message: "" }, 403);
      return json({ error: "not_found", message: "Not found" }, 404);
    };
    cleanups.push(() => {
      answering = undefined;
    });
    return server;
  }

  async function setupForm(projectId: string, connected: (offer: number) => void = () => undefined) {
    const terms = setupTerms(projectId);
    const project: FundingProject = { id: projectId, slug: projectId, reward: { kind: "monthly-pool", monthlyCapMinor: terms.monthlyCapMinor, monthlyCapDisplay: terms.monthlyCapDisplay }, escrow: { chain: "base", deployments: [] } };
    const container = document.body.appendChild(document.createElement("div"));
    const root = createRoot(container);
    cleanups.push(() => root.unmount());
    await act(() => Promise.resolve(root.render(<OwnerVaultSetup project={project} account={actor} githubId={String(actor)} loginHref="/login" onRegistered={() => undefined} onConnected={connected} />)));
    const button = (label: string) => [...container.querySelectorAll("button")].find((entry) => entry.textContent?.trim() === label);
    const enabled = (label: string) => button(label)?.disabled === false;
    const loading = (label: string) => button(label)?.getAttribute("aria-busy") === "true";
    const press = async (label: string) => {
      await expect.poll(() => enabled(label), { timeout: 20_000 }).toBe(true);
      await act(() => Promise.resolve(button(label)?.click()));
    };
    return { container, button, enabled, loading, press };
  }

  const signedByOwner = (address: string, message: string, signature: string) => verifyMessage({ address: address as Hex, message, signature: signature as Hex });
  const confirmations = ["register base", "challenge base", "authorize base"];
  const confirmTitle = "Your GitHub identity and this address become public and permanent.";

  // spec/frontend/ownerVault.md, "The owner confirms the wallet for the chosen network in the setup form, and sees the address it replaces first"
  it("an unconfirmed wallet is confirmed on this page with one signature", async () => {
    const server = setupServer("confirm-setup", "base-mainnet", [], signedByOwner);
    const connected: number[] = [];
    const page = await setupForm("confirm-setup", (offer) => connected.push(offer));
    const wallet = signingWallet();
    act(() => announce("1f0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0a01", wallet, "Confirm wallet"));
    await page.press("Connect Confirm wallet");
    await expect.poll(() => page.enabled("Confirm this wallet")).toBe(true);
    expect({ warned: page.container.textContent?.includes(confirmTitle), account: page.container.querySelector('a[href^="/account"]'), review: page.enabled("Create vault"), posted: server.posted, connected: connected.length }).toEqual({ warned: true, account: null, review: false, posted: [], connected: 1 });
    await page.press("Confirm this wallet");
    await expect.poll(() => page.enabled("Create vault")).toBe(true);
    expect({ posted: server.posted, signatures: wallet.asked.filter((method) => method === "personal_sign").length, connects: wallet.asked.filter((method) => method === "eth_requestAccounts").length, address: page.container.textContent?.includes(owner), offered: page.enabled("Confirm this wallet") }).toEqual({ posted: confirmations, signatures: 1, connects: 1, address: true, offered: false });
  });

  // spec/frontend/ownerVault.md, "The owner confirms the wallet for the chosen network in the setup form, and sees the address it replaces first"
  it("a different saved wallet is replaced only after a yes, never unseen", async () => {
    const saved = "0x00000000000000000000000000000000000000d1";
    const server = setupServer("replace-setup", "base-mainnet", [savedClaim("robinhood", elsewhere), savedClaim("base", saved)], signedByOwner);
    const page = await setupForm("replace-setup");
    const wallet = signingWallet();
    act(() => announce("1f0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0a02", wallet, "Replace wallet"));
    await page.press("Connect Replace wallet");
    await expect.poll(() => page.enabled("Confirm this wallet")).toBe(true);
    const shown = page.container.textContent ?? "";
    expect({ shown: [saved, owner, elsewhere].map((address) => shown.includes(address)), posted: server.posted }).toEqual({ shown: [true, true, false], posted: [] });
    server.wallets = [savedClaim("base", elsewhere)];
    await page.press("Confirm this wallet");
    await expect.poll(() => page.container.textContent).toContain("Your saved wallet changed. Reload the setup options before confirming.");
    expect({ posted: server.posted, signed: wallet.asked.includes("personal_sign") }).toEqual({ posted: [], signed: false });
    server.wallets = [savedClaim("base", saved)];
    await page.press("Confirm this wallet");
    await expect.poll(() => page.enabled("Create vault")).toBe(true);
    expect({ posted: server.posted, saved: page.container.textContent?.includes(saved) }).toEqual({ posted: confirmations, saved: false });
  });

  // spec/frontend/ownerVault.md, "The owner confirms the wallet for the chosen network in the setup form, and sees the address it replaces first"
  it("a declined signature keeps the page usable", async () => {
    const server = setupServer("declined-setup", "base-mainnet", [], signedByOwner);
    const page = await setupForm("declined-setup");
    let declines = 1;
    const wallet = signingWallet((message) => (declines-- > 0 ? Promise.reject(Object.assign(new Error("User rejected"), { code: 4001 })) : account.signMessage({ message: { raw: message } })));
    act(() => announce("1f0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0a03", wallet, "Declining wallet"));
    await page.press("Connect Declining wallet");
    await page.press("Confirm this wallet");
    await expect.poll(() => page.container.querySelector('[role="alert"]')?.textContent).toBe("You declined the wallet request. Not confirmed. Press Confirm this wallet to try again.");
    expect({ review: page.enabled("Create vault"), authorized: server.posted.includes("authorize base") }).toEqual({ review: false, authorized: false });
    await page.press("Confirm this wallet");
    await expect.poll(() => page.enabled("Create vault")).toBe(true);
  });

  // spec/frontend/ownerVault.md, "The owner confirms the wallet for the chosen network in the setup form, and sees the address it replaces first"
  it("a second press while the wallet is open asks for nothing more, and the network and wallet stay as they are", async () => {
    const server = setupServer("held-setup", ["base-mainnet", "robinhood-mainnet"], [], signedByOwner);
    const page = await setupForm("held-setup");
    let release = () => {};
    const opened = new Promise<void>((resolve) => {
      release = resolve;
    });
    const wallet = signingWallet(async (message) => {
      await opened;
      return account.signMessage({ message: { raw: message } });
    });
    act(() => announce("1f0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0a05", wallet, "Held wallet"));
    await page.press("Connect Held wallet");
    await expect.poll(() => page.enabled("Confirm this wallet")).toBe(true);
    await page.press("Having trouble?");
    expect(page.enabled("Reload setup options")).toBe(true);
    await act(() => {
      page.button("Confirm this wallet")?.click();
      page.button("Confirm this wallet")?.click();
      return Promise.resolve();
    });
    await expect.poll(() => wallet.asked.includes("personal_sign")).toBe(true);
    await act(() => Promise.resolve(page.button("Confirm this wallet")?.click()));
    const shown = {
      network: page.container.querySelector("select")?.disabled,
      another: page.enabled("Choose another wallet"),
      reload: page.enabled("Reload setup options"),
      confirming: page.loading("Confirm this wallet"),
      reviewing: page.loading("Create vault"),
    };
    await act(() => Promise.resolve(release()));
    await expect.poll(() => page.enabled("Create vault")).toBe(true);
    expect({ shown, signatures: wallet.asked.filter((method) => method === "personal_sign").length, posted: server.posted }).toEqual({
      shown: { network: true, another: false, reload: false, confirming: true, reviewing: false },
      signatures: 1,
      posted: confirmations,
    });
  });

  // spec/frontend/ownerVault.md, "The owner confirms the wallet for the chosen network in the setup form, and sees the address it replaces first"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
  it("a changed wallet or GitHub account registers nothing", async () => {
    const server = setupServer("changed-setup", "base-mainnet", [], signedByOwner);
    const page = await setupForm("changed-setup");
    const wallet = signingWallet();
    act(() => announce("1f0e0a01-1c2d-4e3f-9a4b-6c7d8e9f0a04", wallet, "Changing wallet"));
    await page.press("Connect Changing wallet");
    wallet.selected = elsewhere;
    await page.press("Confirm this wallet");
    await expect.poll(() => page.container.textContent).toContain("The wallet account or network changed. Connect and review again.");
    wallet.selected = account.address;
    server.session = "77";
    await page.press("Confirm this wallet");
    await expect.poll(() => page.container.textContent).toContain("Your account changed. Reload the setup options before continuing.");
    expect({ posted: server.posted, signed: wallet.asked.includes("personal_sign") }).toEqual({ posted: [], signed: false });
  });

  // spec/frontend/ownerVault.md, "The owner confirms the wallet for the chosen network in the setup form, and sees the address it replaces first"; spec/frontend/wallets.md, "A Solana wallet qualifies only with a solana chain, connect and sign-message features"
  it("a Solana owner confirms the wallet with one signed message", async () => {
    const keys = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
    const raw = new Uint8Array(await crypto.subtle.exportKey("raw", keys.publicKey));
    const solanaAccount: WalletAccount = { address: base58Encode(raw), publicKey: raw, chains: ["solana:mainnet"], features: ["solana:signMessage", "solana:signTransaction"] };
    let signatures = 0;
    const wallet = {
      version: "1.0.0",
      name: "Confirm Solana",
      icon: "data:image/svg+xml,<svg/>",
      chains: ["solana:mainnet"],
      accounts: [solanaAccount],
      features: {
        "standard:connect": { version: "1.0.0", connect: () => Promise.resolve({ accounts: [solanaAccount] }) },
        "solana:signMessage": {
          version: "1.0.0",
          signMessage: async ({ message }: { message: Uint8Array }) => {
            signatures += 1;
            return [{ signedMessage: message, signature: new Uint8Array(await crypto.subtle.sign("Ed25519", keys.privateKey, Uint8Array.from(message))) }];
          },
        },
      },
    } as unknown as Wallet;
    cleanups.push(getWallets().register(wallet));
    const server = setupServer("solana-setup", "solana-mainnet", [], (address, message, signature) =>
      crypto.subtle.verify("Ed25519", keys.publicKey, Uint8Array.from(base64Decode(signature) ?? []), new TextEncoder().encode(message)).then((valid) => valid && address === solanaAccount.address));
    const page = await setupForm("solana-setup");
    await page.press("Connect Confirm Solana");
    await page.press("Confirm this wallet");
    await expect.poll(() => page.enabled("Create vault")).toBe(true);
    expect({ posted: server.posted, signatures }).toEqual({ posted: ["register solana", "challenge solana", "authorize solana"], signatures: 1 });
  });
});
