// spec/settlement/paymentInvestigation.md, "A matching finalized payout is paid if its destination is authorized, otherwise held for investigation"; spec/settlement/composition.md, "An exact finalized event records one receipt and consumes the matching reserve"; spec/settlement/paymentDispatch.md, "A scanner receipt commits through the canonical financial owner"
import { createHash } from "node:crypto";
import { Effect, Layer, Redacted } from "effect";
import type { D1Database, Fetcher } from "@repo/platform/bindings";
import { type Address, type Blockhash, type Signature, SYSTEM_PROGRAM, addressOf, base64Encode, encodeTransaction, signatureOf } from "@repo/platform/chain/solanaWire";
import { D1, first, rows, sql } from "@repo/platform/d1";
import { EffectiveWallet, type Network, Registry, Wallets } from "@repo/ports/backend";
import { noticePorts } from "@repo/operations/live";
import { type Bytes32, type EvmAddress, type Hex, addressWord, bytes32, escrowGetter, evmAddress, factoryGetter, purposeNumber, uintWord } from "../../../src/chain/evm/abi.ts";
import { EVENT_TOPICS } from "../../../src/chain/evm/events.ts";
import { vaultKey, vaultsCall } from "../../../src/chain/evm/factories.ts";
import { AWARD_SIZE, PROJECT_SIZE, accountDiscriminator } from "../../../src/chain/solana/accounts.ts";
import { type Digest, type I64, type U64, digestBytes, i64, i64le, u64, u64le } from "../../../src/chain/solana/bytes.ts";
import { commitAward, payAward } from "../../../src/chain/solana/instructions.ts";
import { PURPOSE_BYTE, type Purpose, awardAddress, awardId, keyBytes, vaultAddress } from "../../../src/chain/solana/pda.ts";
import { compileLegacy } from "../../../src/chain/solana/transactions.ts";
import type { NetworkKey } from "../../../src/kernels/networks.ts";
import type { EvmPaymentDeployment, PaymentDeployment, SolanaPaymentDeployment, VaultAsset } from "../../../src/payments/terms.vibe";
import type { EvmDeployment } from "../../../src/vault/policy.vibe";

const RUNTIME_BYTECODE = "0x6000" as const;
const CODE_SHA256 = createHash("sha256").update(Buffer.from([0x60, 0x00])).digest("hex");
const ZERO_WORD = `0x${"0".repeat(64)}` as Bytes32;
const LEGACY_ROTATION_DELAY = 604800n;
const RPC_URL = "https://rpc.conformance.invalid";

export const chains: Readonly<Record<Network, string>> = { Base: "base", Ethereum: "ethereum", Robinhood: "robinhood", Solana: "solana" };

export function hexHash(seed: string): Bytes32 {
  return `0x${createHash("sha256").update(seed).digest("hex")}` as Bytes32;
}

export function hexAddress(seed: string): EvmAddress {
  return `0x${createHash("sha256").update(seed).digest("hex").slice(0, 40)}` as EvmAddress;
}

function toHex(value: bigint | number): Hex {
  return `0x${BigInt(value).toString(16)}`;
}

function blockHashOf(blockNumber: bigint): Bytes32 {
  return hexHash(`block:${blockNumber.toString()}`);
}

function concatWords(words: ReadonlyArray<Hex>): Hex {
  return `0x${words.map((word) => word.slice(2)).join("")}`;
}

export interface CommittedLogInput {
  readonly txHash: Bytes32;
  readonly blockNumber: bigint;
  readonly logIndex: number;
  readonly obligationId: Bytes32;
  readonly actor: bigint;
  readonly gross: bigint;
  readonly fee: bigint;
  readonly sourceDigest: Bytes32;
}

export interface PaidLogInput {
  readonly txHash: Bytes32;
  readonly blockNumber: bigint;
  readonly logIndex: number;
  readonly obligationId: Bytes32;
  readonly actor: bigint;
  readonly destination: EvmAddress;
  readonly version?: bigint;
  readonly gross: bigint;
  readonly net: bigint;
  readonly fee: bigint;
  readonly vault?: EvmAddress;
}

interface StoredReceipt {
  readonly transactionHash: Bytes32;
  readonly blockHash: Bytes32;
  readonly blockNumber: bigint;
  readonly transactionIndex: number;
  readonly status: "0x1" | "0x0";
  readonly logs: ReadonlyArray<{
    readonly address: EvmAddress;
    readonly topics: ReadonlyArray<Hex>;
    readonly data: Hex;
    readonly blockNumber: Hex;
    readonly blockHash: Bytes32;
    readonly transactionHash: Bytes32;
    readonly transactionIndex: Hex;
    readonly logIndex: Hex;
    readonly removed: boolean;
  }>;
}

export interface EvmFixtureConfig {
  readonly projectId: string;
  readonly network: NetworkKey;
  readonly chain: "base" | "ethereum" | "robinhood";
  readonly chainId: bigint;
  readonly scope: "Ordinary" | "PrivateBounty";
  readonly feeMode?: "charged-on-top";
  readonly vault: EvmAddress;
  readonly asset: EvmAddress;
  readonly decimals: number;
  readonly rpcUrl?: string;
  readonly owner?: EvmAddress;
  readonly feeRecipient?: EvmAddress;
  readonly factory?: EvmAddress;
  readonly registrar?: EvmAddress;
}

export interface EvmFixture {
  readonly deployment: EvmPaymentDeployment;
  readonly asset: VaultAsset;
  readonly fetcher: Fetcher;
  setFinalizedBlock(block: bigint): void;
  addCommitted(input: CommittedLogInput): void;
  addPaid(input: PaidLogInput): void;
  addReverted(txHash: Bytes32, blockNumber: bigint): void;
  clearReceipts(): void;
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function jsonRpcFetcher(handle: (method: string, params: ReadonlyArray<unknown>) => unknown): Fetcher {
  return {
    fetch: async (request: Request) => {
      const parsed = JSON.parse(await request.text()) as { readonly id?: unknown; readonly method?: unknown; readonly params?: unknown };
      const result = handle(textOf(parsed.method), Array.isArray(parsed.params) ? parsed.params : []);
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: parsed.id ?? 1, result }), { status: 200, headers: { "content-type": "application/json" } });
    },
  };
}

export function createEvmFixture(config: EvmFixtureConfig): EvmFixture {
  const owner = config.owner ?? hexAddress(`owner:${config.projectId}`);
  const feeRecipient = config.feeRecipient ?? hexAddress(`fee:${config.projectId}`);
  const factory = config.factory ?? hexAddress(`factory:${config.projectId}`);
  const registrar = config.registrar ?? hexAddress(`registrar:${config.projectId}`);
  const projectIdWord = hexHash(`project:${config.projectId}`);
  const purpose = config.scope === "PrivateBounty" ? (config.feeMode === "charged-on-top" ? "SponsoredBountyPurpose" : "BountyPurpose") : "OrdinaryPurpose";
  const vaultLookup = vaultsCall(vaultKey({ owner, projectId: projectIdWord, asset: config.asset, purpose })).toLowerCase();

  const rpcUrl = config.rpcUrl ?? RPC_URL;
  const review: EvmDeployment = {
    family: "evm",
    projectId: config.projectId,
    network: config.network,
    chain: config.chain,
    chainId: config.chainId,
    scope: config.scope === "PrivateBounty" ? "security-bounty" : "ordinary",
    ...(config.feeMode === "charged-on-top" ? { feeMode: "charged-on-top" as const } : {}),
    vault: config.vault,
    asset: config.asset,
    owner,
    identityAuthority: registrar,
    factory,
    registrar,
    feeRecipient,
    deploymentTransaction: ZERO_WORD,
    sourceCommit: "0".repeat(40),
    bindingDelaySeconds: "0",
    codeSha256: CODE_SHA256,
    factoryCodeSha256: CODE_SHA256,
    scanPageBlocks: 1000n,
    gasCeiling: 100_000n,
    evmUpgrade: undefined,
    maxNativeCostWei: undefined,
    bindingConsentNonceLimit: undefined,
  };

  const deployment: EvmPaymentDeployment = {
    family: "evm",
    projectId: config.projectId,
    network: config.network,
    chain: config.chain,
    chainId: config.chainId,
    scope: config.scope,
    ...(config.feeMode === "charged-on-top" ? { feeMode: "charged-on-top" as const } : {}),
    vault: config.vault,
    owner,
    feeRecipient,
    rpc: Redacted.make([rpcUrl]),
    review,
  };

  const factoryAnswers = new Map<string, Hex>([
    [factoryGetter("registrar").toLowerCase(), addressWord(registrar)],
    [factoryGetter("feeRecipient").toLowerCase(), addressWord(feeRecipient)],
    [factoryGetter("bindingDelay").toLowerCase(), uintWord(0n)],
    [factoryGetter("AUTHORITY_ROTATION_DELAY").toLowerCase(), uintWord(LEGACY_ROTATION_DELAY)],
    [vaultLookup, addressWord(config.vault)],
  ]);

  const vaultAnswers = new Map<string, Hex>([
    [escrowGetter("token").toLowerCase(), addressWord(config.asset)],
    [escrowGetter("owner").toLowerCase(), addressWord(owner)],
    [escrowGetter("feeRecipient").toLowerCase(), addressWord(feeRecipient)],
    [escrowGetter("factory").toLowerCase(), addressWord(factory)],
    [escrowGetter("bindingDelay").toLowerCase(), uintWord(0n)],
    [escrowGetter("purpose").toLowerCase(), uintWord(BigInt(purposeNumber(purpose)))],
    [escrowGetter("projectId").toLowerCase(), projectIdWord],
  ]);

  let finalizedBlock = 1_000_000n;
  const receipts = new Map<string, StoredReceipt>();
  const blockTransactions = new Map<string, Bytes32[]>();

  function indexTx(blockNumber: bigint, txHash: Bytes32): number {
    const key = blockNumber.toString();
    const list = blockTransactions.get(key) ?? [];
    const existing = list.indexOf(txHash);
    if (existing >= 0) return existing;
    list.push(txHash);
    blockTransactions.set(key, list);
    return list.length - 1;
  }

  function recordReceipt(txHash: Bytes32, blockNumber: bigint, status: "0x1" | "0x0", logs: StoredReceipt["logs"]): void {
    const lower = txHash.toLowerCase() as Bytes32;
    const transactionIndex = indexTx(blockNumber, lower);
    receipts.set(lower, { transactionHash: lower, blockHash: blockHashOf(blockNumber), blockNumber, transactionIndex, status, logs });
  }

  function rpcResult(method: string, params: ReadonlyArray<unknown>): unknown {
    if (method === "eth_chainId") return toHex(config.chainId);
    if (method === "eth_getCode") return RUNTIME_BYTECODE;
    if (method === "eth_getStorageAt") return ZERO_WORD;
    if (method === "eth_getBlockByNumber") {
      const tag = textOf(params[0]);
      const num = tag === "finalized" || tag === "latest" || tag === "safe" ? finalizedBlock : BigInt(tag);
      return { number: toHex(num), hash: blockHashOf(num), parentHash: ZERO_WORD, timestamp: "0x67000000", transactions: blockTransactions.get(num.toString()) ?? [] };
    }
    if (method === "eth_getTransactionReceipt") {
      const found = receipts.get(textOf(params[0]).toLowerCase());
      if (found === undefined) return null;
      return {
        transactionHash: found.transactionHash,
        blockHash: found.blockHash,
        blockNumber: toHex(found.blockNumber),
        transactionIndex: toHex(found.transactionIndex),
        status: found.status,
        from: owner,
        to: config.vault,
        gasUsed: "0x5208",
        logs: found.logs,
      };
    }
    if (method === "eth_call") {
      const call = (params[0] ?? {}) as { readonly to?: unknown; readonly data?: unknown };
      const to = typeof call.to === "string" ? evmAddress(call.to) : undefined;
      const data = typeof call.data === "string" ? call.data.toLowerCase() : "";
      if (to === factory) return factoryAnswers.get(data) ?? ZERO_WORD;
      if (to === config.vault) return vaultAnswers.get(data) ?? ZERO_WORD;
      return ZERO_WORD;
    }
    return null;
  }

  const fetcher = jsonRpcFetcher(rpcResult);

  return {
    deployment,
    asset: { address: config.asset, decimals: config.decimals },
    fetcher,
    setFinalizedBlock: (block) => { finalizedBlock = block; },
    addCommitted: (input) => {
      const lower = input.txHash.toLowerCase() as Bytes32;
      const blockHash = blockHashOf(input.blockNumber);
      const transactionIndex = indexTx(input.blockNumber, lower);
      recordReceipt(lower, input.blockNumber, "0x1", [{
        address: config.vault,
        topics: [EVENT_TOPICS.AwardCommitted, input.obligationId, uintWord(input.actor)],
        data: concatWords([uintWord(input.gross), uintWord(input.fee), input.sourceDigest]),
        blockNumber: toHex(input.blockNumber),
        blockHash,
        transactionHash: lower,
        transactionIndex: toHex(transactionIndex),
        logIndex: toHex(input.logIndex),
        removed: false,
      }]);
    },
    addPaid: (input) => {
      const lower = input.txHash.toLowerCase() as Bytes32;
      const blockHash = blockHashOf(input.blockNumber);
      const transactionIndex = indexTx(input.blockNumber, lower);
      recordReceipt(lower, input.blockNumber, "0x1", [{
        address: input.vault ?? config.vault,
        topics: [EVENT_TOPICS.Paid, input.obligationId, uintWord(input.actor), addressWord(input.destination)],
        data: concatWords([uintWord(input.version ?? 1n), uintWord(input.gross), uintWord(input.net), uintWord(input.fee)]),
        blockNumber: toHex(input.blockNumber),
        blockHash,
        transactionHash: lower,
        transactionIndex: toHex(transactionIndex),
        logIndex: toHex(input.logIndex),
        removed: false,
      }]);
    },
    addReverted: (txHash, blockNumber) => {
      recordReceipt(txHash, blockNumber, "0x0", []);
    },
    clearReceipts: () => {
      receipts.clear();
      blockTransactions.clear();
    },
  };
}

export function solanaAddressFromSeed(seed: string): Address {
  return addressOf(createHash("sha256").update(seed).digest()) as Address;
}

export function solanaSignatureFromSeed(seed: string): Signature {
  const bytes = new Uint8Array(64);
  bytes.set(createHash("sha256").update(`${seed}:a`).digest(), 0);
  bytes.set(createHash("sha256").update(`${seed}:b`).digest(), 32);
  return signatureOf(bytes) as Signature;
}

function signatureBytesFromSeed(seed: string): Uint8Array {
  const bytes = new Uint8Array(64);
  bytes.set(createHash("sha256").update(`${seed}:a`).digest(), 0);
  bytes.set(createHash("sha256").update(`${seed}:b`).digest(), 32);
  return bytes;
}

export interface SolanaFixtureConfig {
  readonly projectId: string;
  readonly network: string;
  readonly scope: "Ordinary" | "PrivateBounty";
  readonly feeMode?: "charged-on-top";
  readonly decimals: number;
  readonly rpcUrl?: string;
}

function checkedU64(value: bigint): U64 {
  const checked = u64(value);
  if (checked === undefined) throw new RangeError(`expected u64, got ${value}`);
  return checked;
}

function checkedI64(value: bigint): I64 {
  const checked = i64(value);
  if (checked === undefined) throw new RangeError(`expected i64, got ${value}`);
  return checked;
}

export interface SolanaFixture {
  readonly deployment: SolanaPaymentDeployment;
  readonly asset: VaultAsset;
  readonly fetcher: Fetcher;
  obligationIdFor(sourceDigest: Digest): Digest;
  addCommitted(input: { readonly txSeed: string; readonly slot: number; readonly source: Digest; readonly actor: bigint; readonly gross: bigint; readonly fee: bigint }): Signature;
  addPaid(input: { readonly txSeed: string; readonly slot: number; readonly source: Digest; readonly actor: bigint; readonly gross: bigint; readonly fee: bigint; readonly destination: Address }): Signature;
  addReverted(txSeed: string, slot: number): Signature;
  clearTransactions(): void;
}

function encodeProjectAccount(input: { readonly owner: Address; readonly feeRecipient: Address; readonly mint: Address; readonly purpose: Purpose }): Uint8Array {
  const data = new Uint8Array(PROJECT_SIZE);
  data.set(accountDiscriminator("Project"), 0);
  data.set(keyBytes(input.owner), 8);
  data.set(keyBytes(input.feeRecipient), 136);
  data.set(keyBytes(input.mint), 168);
  data.set(keyBytes(SYSTEM_PROGRAM), 257);
  data[306] = PURPOSE_BYTE[input.purpose];
  return data;
}

function encodeAwardAccount(input: { readonly project: Address; readonly source: Digest; readonly obligation: Digest; readonly actor: U64; readonly gross: U64; readonly principal: U64; readonly fee: U64; readonly paid: boolean }): Uint8Array {
  const data = new Uint8Array(AWARD_SIZE);
  data.set(accountDiscriminator("Obligation"), 0);
  data.set(u64le(input.gross), 8);
  data.set(digestBytes(input.source), 16);
  data.set(keyBytes(input.project), 48);
  data.set(digestBytes(input.obligation), 80);
  data.set(u64le(input.actor), 112);
  data.set(u64le(input.principal), 120);
  data.set(u64le(input.fee), 128);
  data[136] = input.paid ? 1 : 0;
  data.set(i64le(checkedI64(1n)), 137);
  return data;
}

export function createSolanaFixture(config: SolanaFixtureConfig): SolanaFixture {
  const rpcUrl = config.rpcUrl ?? "https://solana-rpc.conformance.invalid";
  const program = solanaAddressFromSeed(`solana:program:${config.projectId}`);
  const project = solanaAddressFromSeed(`solana:project:${config.projectId}:${config.scope}`);
  const owner = solanaAddressFromSeed(`solana:owner:${config.projectId}`);
  const feeRecipient = solanaAddressFromSeed(`solana:fee:${config.projectId}`);
  const genesis = solanaAddressFromSeed(`solana:genesis:${config.projectId}`);
  const mint = SYSTEM_PROGRAM;
  const vault = vaultAddress(program, project);
  const blockhash = solanaAddressFromSeed("solana:blockhash") as unknown as Blockhash;
  const purpose: Purpose = config.scope === "PrivateBounty" ? (config.feeMode === "charged-on-top" ? "SponsoredBounty" : "Bounty") : "Ordinary";

  const deployment: SolanaPaymentDeployment = {
    family: "solana",
    projectId: config.projectId,
    network: config.network,
    chain: "solana",
    scope: config.scope,
    ...(config.feeMode === "charged-on-top" ? { feeMode: "charged-on-top" as const } : {}),
    vault,
    owner,
    feeRecipient,
    program,
    project,
    mint,
    genesis,
    rpc: Redacted.make([rpcUrl]),
  };

  const accounts = new Map<string, { readonly owner: Address; readonly lamports: number; readonly data: Uint8Array }>();
  const transactions = new Map<string, { readonly slot: number; readonly wire: string; readonly err: unknown; readonly accounts: number }>();

  function resetBaseAccounts(): void {
    accounts.clear();
    accounts.set(project, { owner: program, lamports: 1_000_000, data: encodeProjectAccount({ owner, feeRecipient, mint, purpose }) });
    accounts.set(vault, { owner: program, lamports: 1_000_000_000, data: new Uint8Array(0) });
  }
  resetBaseAccounts();

  function recordTx(txSeed: string, slot: number, instructions: ReadonlyArray<ReturnType<typeof commitAward>>, err: unknown): Signature {
    const compiled = compileLegacy({ payer: owner, blockhash, instructions });
    if (compiled.kind !== "compiled") throw new Error(`failed to compile solana tx: ${compiled.issue}`);
    const sigBytes = signatureBytesFromSeed(txSeed);
    const signatures = Array.from({ length: compiled.message.header.requiredSignatures }, (_, idx) => idx === 0 ? sigBytes : new Uint8Array(64).fill(idx + 1));
    const encoded = encodeTransaction({ signatures, message: compiled.message });
    if (encoded === undefined) throw new Error("failed to encode solana tx");
    const sig = signatureOf(sigBytes) as Signature;
    transactions.set(sig, { slot, wire: base64Encode(encoded), err, accounts: compiled.message.accountKeys.length });
    return sig;
  }

  function rpcResult(method: string, params: ReadonlyArray<unknown>): unknown {
    if (method === "getGenesisHash") return genesis;
    if (method === "getSignaturesForAddress") {
      return [...transactions.entries()].reverse().map(([signature, entry]) => ({
        signature,
        slot: entry.slot,
        err: entry.err,
        memo: null,
        blockTime: 1_900_000_000,
        confirmationStatus: "finalized",
      }));
    }
    if (method === "getAccountInfo") {
      const found = accounts.get(textOf(params[0]));
      return {
        context: { slot: 100 },
        value: found === undefined ? null : { owner: found.owner, lamports: found.lamports, data: [base64Encode(found.data), "base64"], executable: false },
      };
    }
    if (method === "getSignatureStatuses") {
      const sigs = Array.isArray(params[0]) ? params[0].map(textOf) : [];
      return {
        context: { slot: 100 },
        value: sigs.map((sig) => {
          const found = transactions.get(sig);
          return found === undefined ? null : { slot: found.slot, confirmations: null, err: found.err, confirmationStatus: "finalized" };
        }),
      };
    }
    if (method === "getTransaction") {
      const found = transactions.get(textOf(params[0]));
      if (found === undefined) return null;
      return {
        slot: found.slot,
        blockTime: 1_900_000_000,
        transaction: [found.wire, "base64"],
        meta: { err: found.err, fee: 5000, preBalances: Array.from({ length: found.accounts }, () => 0), postBalances: Array.from({ length: found.accounts }, () => 0), preTokenBalances: [], postTokenBalances: [], loadedAddresses: { writable: [], readonly: [] }, innerInstructions: [] },
      };
    }
    if (method === "getBlock") {
      const slot = Number(params[0] ?? 1);
      return {
        blockhash: solanaAddressFromSeed(`solana:block:${slot}`),
        previousBlockhash: solanaAddressFromSeed(`solana:block:${Math.max(0, slot - 1)}`),
        parentSlot: Math.max(0, slot - 1),
        blockHeight: slot,
        blockTime: 1_900_000_000,
      };
    }
    return null;
  }

  const fetcher = jsonRpcFetcher(rpcResult);

  return {
    deployment,
    asset: { address: mint, decimals: config.decimals },
    fetcher,
    obligationIdFor: (sourceDigest) => awardId(project, sourceDigest),
    addCommitted: (input) => {
      const obligation = awardId(project, input.source);
      const award = awardAddress(program, project, obligation);
      const actor = checkedU64(input.actor);
      const gross = checkedU64(input.gross);
      const fee = checkedU64(input.fee);
      const principal = checkedU64(input.gross - input.fee);
      accounts.set(award, {
        owner: program,
        lamports: 1_000_000,
        data: encodeAwardAccount({ project, source: input.source, obligation, actor, gross, principal, fee, paid: false }),
      });
      const instruction = purpose === "SponsoredBounty"
        ? commitAward({ program, project, owner, purpose: "SponsoredBounty", source: input.source, actor, award: principal })
        : commitAward({ program, project, owner, purpose, source: input.source, actor, gross });
      return recordTx(input.txSeed, input.slot, [instruction], null);
    },
    addPaid: (input) => {
      const obligation = awardId(project, input.source);
      const award = awardAddress(program, project, obligation);
      const actor = checkedU64(input.actor);
      const gross = checkedU64(input.gross);
      const fee = checkedU64(input.fee);
      const principal = checkedU64(input.gross - input.fee);
      accounts.set(award, {
        owner: program,
        lamports: 1_000_000,
        data: encodeAwardAccount({ project, source: input.source, obligation, actor, gross, principal, fee, paid: true }),
      });
      const instructions = payAward({ program, project, payer: owner, asset: { kind: "Native" }, actor, award: obligation, destination: input.destination, version: checkedU64(1n) });
      return recordTx(input.txSeed, input.slot, instructions, null);
    },
    addReverted: (txSeed, slot) => {
      const source = createHash("sha256").update(`reverted:${txSeed}`).digest("hex") as Digest;
      const instruction = purpose === "SponsoredBounty"
        ? commitAward({ program, project, owner, purpose: "SponsoredBounty", source, actor: checkedU64(1n), award: checkedU64(1n) })
        : commitAward({ program, project, owner, purpose, source, actor: checkedU64(1n), gross: checkedU64(1n) });
      return recordTx(txSeed, slot, [instruction], { InstructionError: [0, "Custom"] });
    },
    clearTransactions: () => {
      transactions.clear();
      resetBaseAccounts();
    },
  };
}

export function routedFetcher(routes: Readonly<Record<string, Fetcher>>): Fetcher {
  return {
    fetch: (request: Request) => {
      const origin = new URL(request.url).origin;
      const target = routes[origin];
      if (target === undefined) return Promise.resolve(new Response("unknown rpc route", { status: 404 }));
      return target.fetch(request);
    },
  };
}

export interface WalletPortControl {
  isCleared?(githubId: string, chain: string): boolean;
  activeClaim?(githubId: string, chain: string): string | undefined;
}

export function paymentPorts(control?: WalletPortControl) {
  return Layer.mergeAll(
    Layer.effect(Wallets, Effect.gen(function* () {
      const db = yield* D1;
      const query = <A, E>(effect: Effect.Effect<A, E, D1>) => Effect.provideService(effect, D1, db);
      return {
        effective: (owner) => query(first(EffectiveWallet, sql`SELECT wallet_address AS address, id AS claimId, record_sha256 AS digest FROM effective_payment_wallet_claims WHERE github_user_id = ${owner.githubId} AND chain = ${chains[owner.network]}`)),
        payable: (owner) => {
          const chain = chains[owner.network];
          if (control?.isCleared?.(owner.githubId, chain)) return Effect.succeed(undefined);
          if (control?.activeClaim !== undefined) {
            const claimId = control.activeClaim(owner.githubId, chain);
            if (claimId === undefined) return Effect.succeed(undefined);
            return query(first(EffectiveWallet, sql`SELECT w.wallet_address AS address, w.id AS claimId, w.record_sha256 AS digest FROM wallet_claims w JOIN payment_wallet_authorizations a ON a.claim_id = w.id AND a.github_user_id = w.github_user_id WHERE w.id = ${claimId} AND w.github_user_id = ${owner.githubId} AND w.chain = ${chain}`));
          }
          return query(first(EffectiveWallet, sql`SELECT e.wallet_address AS address, e.id AS claimId, e.record_sha256 AS digest FROM effective_payment_wallet_claims e WHERE e.github_user_id = ${owner.githubId} AND e.chain = ${chain} AND EXISTS (SELECT 1 FROM payment_wallet_authorizations a WHERE a.claim_id = e.id AND a.github_user_id = e.github_user_id)`));
        },
        authorized: (owner) => query(rows(EffectiveWallet, sql`SELECT w.wallet_address AS address, w.id AS claimId, w.record_sha256 AS digest FROM wallet_claims w JOIN payment_wallet_authorizations a ON a.claim_id = w.id AND a.github_user_id = w.github_user_id WHERE w.github_user_id = ${owner.githubId} AND w.chain = ${chains[owner.network]} ORDER BY a.rowid`)),
        fence: (pin) => Effect.succeed(sql`EXISTS (SELECT 1 FROM effective_payment_wallet_claims w JOIN payment_wallet_authorizations a ON a.claim_id = w.id AND a.github_user_id = w.github_user_id WHERE w.id = ${pin.claimId} AND w.record_sha256 = ${pin.digest} AND w.github_user_id = ${pin.githubId} AND w.chain = ${chains[pin.network]})`),
      };
    })),
    noticePorts,
    Layer.succeed(Registry, {
      project: (projectId) => Effect.succeed({
        projectId,
        revision: 1,
        manifestSha256: "0".repeat(64),
        rowStatus: "Active" as const,
        manifestStatus: "Active" as const,
        listingTier: "Community" as const,
        retirement: "NotRetired" as const,
        stewardGithubId: "7",
        stewardAccount: "UserSteward" as const,
        listing: { fromApplication: false },
        repositories: [],
        closureConsent: false,
      }),
      byRepository: () => Effect.succeed(undefined),
      byPath: () => Effect.succeed(undefined),
      active: () => Effect.succeed([]),
      pausedProjects: () => Effect.succeed([]),
      fence: () => Effect.succeed(sql`1`),
      appendVaultRegistration: () => Effect.die(new Error("conformance payment driver registers no vaults")),
    }),
  );
}

export async function insertWalletAuthorization(db: D1Database, input: {
  readonly claimId: string;
  readonly githubUserId: string;
  readonly chain: string;
  readonly address: string;
  readonly digest: string;
  readonly supersedes: string | null;
  readonly at: string;
}): Promise<void> {
  const body = createHash("sha256").update(`body:${input.claimId}`).digest("hex");
  await db.batch([
    db.prepare("INSERT INTO wallet_claims (id, github_user_id, github_login, wallet_address, source, issue_repository, issue_number, source_body_sha256, observed_at, record_sha256, supersedes_claim_id, created_at, chain) VALUES (?, ?, ?, ?, 'd1_registry', NULL, NULL, ?, ?, ?, ?, ?, ?)").bind(input.claimId, input.githubUserId, `member-${input.githubUserId}`, input.address, body, input.at, input.digest, input.supersedes, input.at, input.chain),
    db.prepare("INSERT INTO payment_wallet_challenges (id, claim_id, github_user_id, message, expires_at, consumed_at) VALUES (?, ?, ?, 'conformance', '2099-01-01T00:00:00.000Z', ?)").bind(`challenge-${input.claimId}`, input.claimId, input.githubUserId, input.at),
    db.prepare("INSERT INTO payment_wallet_authorizations (claim_id, github_user_id, authorized_at, challenge_id, signature) VALUES (?, ?, ?, ?, 'conformance')").bind(input.claimId, input.githubUserId, input.at, `challenge-${input.claimId}`),
  ]);
}

export async function seedVaultSnapshot(db: D1Database, deployment: PaymentDeployment, asset: VaultAsset, at: string): Promise<void> {
  await db.prepare("INSERT INTO vault_snapshots (project_id, network, chain, vault, asset_address, asset_decimals, total_deposited, total_paid, total_payout_fees, total_gross_withdrawn, total_withdrawal_fees, total_service_fees, free_balance, reserved_principal, reserved_fees, accrued_fees, reserved, block_number, block_time, observed_at) VALUES (?, ?, ?, ?, ?, ?, '0', '0', '0', '0', '0', '0', NULL, NULL, NULL, NULL, NULL, '1', ?, ?) ON CONFLICT (project_id, network, vault) DO NOTHING")
    .bind(deployment.projectId, deployment.network, deployment.chain, deployment.vault, asset.address, asset.decimals, at, at).run();
}

export async function seedRewardMonth(db: D1Database, input: {
  readonly projectId: string;
  readonly period: string;
  readonly network: string;
  readonly vault: string;
  readonly sourceDigest: string;
  readonly actor: string;
  readonly gross: bigint;
  readonly fee: bigint;
  readonly at: string;
}): Promise<void> {
  const sha = "0".repeat(64);
  await db.batch([
    db.prepare("INSERT INTO monthly_reward_bases (project_id, period, manifest, manifest_sha256, source_snapshot_sha256, cap_base, recipient_count, created_at) VALUES (?, ?, '{}', ?, ?, ?, 1, ?) ON CONFLICT DO NOTHING").bind(input.projectId, input.period, sha, sha, input.gross.toString(), input.at),
    db.prepare("INSERT INTO monthly_payment_runs (project_id, period, trigger, actor_id, allocation_sequence, snapshot, snapshot_sha256, network, vault, total_gross_base, frozen_at, obligations_created_at) VALUES (?, ?, 'automatic', NULL, 0, '{}', ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING").bind(input.projectId, input.period, sha, input.network, input.vault, input.gross.toString(), input.at, input.at),
    db.prepare("INSERT INTO monthly_payment_obligations (project_id, period, github_user_id, github_login, gross_base, fee_base, source_digest, network, vault, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(input.projectId, input.period, input.actor, `member-${input.actor}`, input.gross.toString(), input.fee.toString(), input.sourceDigest, input.network, input.vault, input.at),
  ]);
}

export async function seedApprovedBounty(db: D1Database, input: {
  readonly caseId: string;
  readonly projectId: string;
  readonly obligationId: string;
  readonly sourceDigest: string;
  readonly network: string;
  readonly vault: string;
  readonly asset: string;
  readonly decimals: number;
  readonly gross: bigint;
  readonly fee: bigint;
  readonly actor: string;
  readonly at: string;
}): Promise<void> {
  const manifest = JSON.stringify({ id: input.projectId, status: "active", repositories: [{ id: "slop-test/bounty" }] });
  const sha = "0".repeat(64);
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, created_at) VALUES (?, 1, ?, ?, 'conformance', ?)").bind(input.projectId, manifest, sha, input.at),
    db.prepare("INSERT OR IGNORE INTO projects (id, status, revision, manifest, manifest_sha256, created_at, updated_at) VALUES (?, 'active', 1, ?, ?, ?, ?)").bind(input.projectId, manifest, sha, input.at, input.at),
    db.prepare("INSERT INTO security_cases (id, project_id, advisory_repository, advisory_ghsa, reporter_github_id, reporter_github_login, submission_state, received_at, verified_at, verified_by_github_id, policy_revision, terms, evidence_digest, receipt_state, remediation_state, award_state, payment_state, disclosure_state, recognition, appeal_state, revision, created_at, updated_at) VALUES (?, ?, 'slop-test/bounty', NULL, ?, ?, 'verified', ?, ?, '1', 1, '{}', ?, 'confirmed', 'resolved', 'approved', 'not-applicable', 'embargoed', 'private', 'none', 1, ?, ?)")
      .bind(input.caseId, input.projectId, input.actor, `member-${input.actor}`, input.at, input.at, sha, input.at, input.at),
    db.prepare("INSERT INTO security_settlements (case_id, obligation_id, source_digest, network, vault, asset, asset_decimals, gross_base, fee_base, reporter_github_id, approved_by, approved_at, case_revision, deployment) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '1', ?, 1, ?)")
      .bind(input.caseId, input.obligationId, input.sourceDigest, input.network, input.vault, input.asset, input.decimals, input.gross.toString(), input.fee.toString(), input.actor, input.at, JSON.stringify({ projectId: input.projectId })),
  ]);
}

export function asBytes32(value: string): Bytes32 {
  const checked = bytes32(value);
  if (checked === undefined) throw new Error(`expected bytes32, got ${value}`);
  return checked;
}
