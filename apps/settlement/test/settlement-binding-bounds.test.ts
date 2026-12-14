import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { privateKeyToAccount } from "viem/accounts";
import type { Hex } from "@repo/platform/chain/evm";
import { sha256Hex, webCrypto } from "@repo/platform/crypto";
import { D1, d1, sql } from "@repo/platform/d1";
import { outboundVia } from "@repo/platform/http";
import { fileJournal } from "@repo/platform/journal";
import { database, migrate, startWorker } from "@repo/platform/testing";
import { settableClock } from "@repo/platform/testing/clock";
import { frozenCopy } from "@repo/platform/testing/frozen";
import { migrationsDir } from "@repo/platform/testing/paths";
import { hexToBytes } from "@noble/hashes/utils.js";
import {
  type Bytes32,
  type EvmAddress,
  addressWord,
  awardCall,
  bindingCall,
  escrowGetter,
  evmAddress,
  factoryGetter,
  uintWord,
} from "../src/chain/evm/abi.ts";
import { bindCalldata, bindingTypedData } from "../src/chain/evm/typedData.ts";
import { ordinaryFeeBase } from "../src/kernels/fees.ts";
import { loadBinding } from "../src/journal/bindings.vibe";
import { createJournal, ordinaryScope, within } from "../src/journal/journal.vibe";
import {
  type BindingCandidate,
  bindStoredDestination,
  bindingCandidates,
  ordinaryTables,
  paymentWalletMessage,
  rankedCandidates,
  reconcileStoredBinding,
  registryAuthorization,
} from "../src/signer/binding.vibe";
import {
  type Attempt,
  AttemptHeld,
  AttesterConfig,
  attesterAccount,
  attesterConfig,
  reviewedDeployment,
} from "../src/signer/evm.vibe";
import { STORED_BINDING, addPending, checkedKey, revertedKey, textDigest } from "../src/signer/stored.vibe";

const network = "base-mainnet";
const projectId = "binding-bounds-project";
const otherProjectId = "binding-bounds-other-project";
const sourceCommit = "7fdedd3507c3f79217ccc896ace0e0b7472ca092";

const SIGNER_KEY: Hex = `0x${"11".repeat(32)}`;
const WALLET_KEY: Hex = `0x${"22".repeat(32)}`;
const SIGNER_ACCOUNT = privateKeyToAccount(SIGNER_KEY);
const WALLET_ACCOUNT = privateKeyToAccount(WALLET_KEY);
const SIGNER_ADDR = evmAddress(SIGNER_ACCOUNT.address)!;
const WALLET_ADDR = evmAddress(WALLET_ACCOUNT.address)!;

const VAULT_LOWER = "0x000000000000000000000000000000000000a1b2" as EvmAddress;
const VAULT_MIXED = "0x000000000000000000000000000000000000A1B2";
const FACTORY_ADDR = "0x000000000000000000000000000000000000f001" as EvmAddress;
const ASSET_ADDR = "0x000000000000000000000000000000000000c001" as EvmAddress;
const OWNER_ADDR = "0x000000000000000000000000000000000000d001" as EvmAddress;
const FEE_ADDR = "0x000000000000000000000000000000000000e001" as EvmAddress;
const REGISTRAR_ADDR = "0x000000000000000000000000000000000000b001" as EvmAddress;
const ZERO_ADDR = "0x0000000000000000000000000000000000000000" as EvmAddress;
const PROJECT_WORD = `0x${"55".repeat(32)}` as Bytes32;
const DEPLOY_TX = `0x${"77".repeat(32)}` as Bytes32;
const RUNTIME_CODE = "0x6001600055" as Hex;
const ZERO_WORD: Hex = `0x${"00".repeat(32)}`;

const BASE_NOW_SEC = 1_700_000_000;
const BASE_NOW_MS = BASE_NOW_SEC * 1000;

function joinWords(words: ReadonlyArray<string>): Hex {
  return `0x${words.map((w) => w.replace(/^0x/u, "")).join("")}`;
}

function encodeAwardWords(input: {
  readonly actor: bigint;
  readonly gross: bigint;
  readonly fee: bigint;
  readonly sourceDigest: string;
  readonly committedAt: bigint;
  readonly paid: boolean;
}): Hex {
  return joinWords([
    uintWord(input.actor),
    uintWord(input.gross),
    uintWord(input.fee),
    input.sourceDigest.replace(/^0x/u, "").padStart(64, "0"),
    uintWord(input.committedAt),
    uintWord(input.paid ? 1n : 0n),
  ]);
}

function encodeBindingWords(input: {
  readonly destination: EvmAddress;
  readonly version: bigint;
  readonly claimDigest: string;
  readonly activatesAt: bigint;
  readonly cancelled: boolean;
}): Hex {
  return joinWords([
    addressWord(input.destination),
    uintWord(input.version),
    input.claimDigest.replace(/^0x/u, "").padStart(64, "0"),
    uintWord(input.activatesAt),
    uintWord(input.cancelled ? 1n : 0n),
  ]);
}

interface MockReceiptSpec {
  readonly status: "0x1" | "0x0";
  readonly blockNumber: bigint;
  readonly blockHash: Hex;
  readonly transactionHash: Hex;
  readonly transactionIndex?: number;
}

interface MockRpcOptions {
  readonly vault?: EvmAddress;
  readonly factory?: EvmAddress;
  readonly latestBlock?: bigint;
  readonly latestTimestamp?: number;
  readonly finalizedBlock?: bigint;
  readonly finalizedTimestamp?: number;
  readonly receipts?: ReadonlyArray<MockReceiptSpec | null>;
  readonly canonicalBlocks?: Readonly<Record<string, { readonly hash: Hex; readonly transactions: ReadonlyArray<Hex>; readonly timestamp?: number }>>;
  readonly award?: {
    readonly actor: bigint;
    readonly gross: bigint;
    readonly fee: bigint;
    readonly sourceDigest: string;
    readonly committedAt: bigint;
    readonly paid: boolean;
  };
  readonly binding?: {
    readonly destination: EvmAddress;
    readonly version: bigint;
    readonly claimDigest: string;
    readonly activatesAt: bigint;
    readonly cancelled: boolean;
  };
  readonly onSendRaw?: (raw: Hex) => Hex;
}

function makeMockRpcFetch(options: MockRpcOptions = {}) {
  const vault = options.vault ?? VAULT_LOWER;
  const factory = options.factory ?? FACTORY_ADDR;
  const latestBlock = options.latestBlock ?? 200n;
  const latestTimestamp = options.latestTimestamp ?? BASE_NOW_SEC;
  const finalizedBlock = options.finalizedBlock ?? 190n;
  const finalizedTimestamp = options.finalizedTimestamp ?? BASE_NOW_SEC - 60;
  let receiptCalls = 0;
  let sendRawCalls = 0;

  const factoryRegistrar = factoryGetter("registrar").toLowerCase();
  const factoryFee = factoryGetter("feeRecipient").toLowerCase();
  const factoryBindingDelay = factoryGetter("bindingDelay").toLowerCase();
  const factoryRotationDelay = factoryGetter("AUTHORITY_ROTATION_DELAY").toLowerCase();
  const escrowToken = escrowGetter("token").toLowerCase();
  const escrowOwner = escrowGetter("owner").toLowerCase();
  const escrowFee = escrowGetter("feeRecipient").toLowerCase();
  const escrowFactory = escrowGetter("factory").toLowerCase();
  const escrowBindingDelay = escrowGetter("bindingDelay").toLowerCase();
  const escrowPurpose = escrowGetter("purpose").toLowerCase();
  const escrowProjectId = escrowGetter("projectId").toLowerCase();
  const escrowAuthority = escrowGetter("identityAuthority").toLowerCase();
  const awardSelector = awardCall(`0x${"11".repeat(32)}` as Bytes32).slice(0, 10).toLowerCase();
  const bindingSelector = bindingCall(1n).slice(0, 10).toLowerCase();

  const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const raw =
      typeof init?.body === "string"
        ? init.body
        : init?.body instanceof Uint8Array
          ? new TextDecoder().decode(init.body)
          : init?.body instanceof ArrayBuffer
            ? new TextDecoder().decode(new Uint8Array(init.body))
            : input instanceof Request
              ? await input.clone().text()
              : await new Response(init?.body).text();
    const parsed = JSON.parse(raw) as {
      readonly id?: number;
      readonly method: string;
      readonly params?: ReadonlyArray<unknown>;
    };
    const reply = (result: unknown) =>
      new Response(JSON.stringify({ jsonrpc: "2.0", id: parsed.id ?? 1, result }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });

    if (parsed.method === "eth_chainId") return reply("0x2105");
    if (parsed.method === "eth_getCode") return reply(RUNTIME_CODE);
    if (parsed.method === "eth_getStorageAt") return reply(ZERO_WORD);
    if (parsed.method === "eth_getTransactionCount") return reply("0x1");
    if (parsed.method === "eth_estimateGas") return reply("0x20000");
    if (parsed.method === "eth_getTransactionByHash") return reply(null);
    if (parsed.method === "eth_sendRawTransaction") {
      sendRawCalls += 1;
      const firstParam = parsed.params?.[0];
      const rawTx: Hex = typeof firstParam === "string" && firstParam.startsWith("0x") ? (firstParam as Hex) : "0x";
      const txId = options.onSendRaw ? options.onSendRaw(rawTx) : `0x${"ee".repeat(32)}`;
      return reply(txId);
    }
    if (parsed.method === "eth_getTransactionReceipt") {
      const idx = receiptCalls;
      receiptCalls += 1;
      const list = options.receipts ?? [];
      const spec = idx < list.length ? list[idx] : list[list.length - 1] ?? null;
      if (spec === null || spec === undefined) return reply(null);
      return reply({
        transactionHash: spec.transactionHash,
        blockHash: spec.blockHash,
        blockNumber: `0x${spec.blockNumber.toString(16)}`,
        transactionIndex: `0x${(spec.transactionIndex ?? 0).toString(16)}`,
        status: spec.status,
        from: SIGNER_ADDR,
        to: vault,
        gasUsed: "0x10000",
        logs: [],
      });
    }
    if (parsed.method === "eth_getBlockByNumber") {
      const firstParam = parsed.params?.[0];
      const ref = (typeof firstParam === "string" ? firstParam : "latest").toLowerCase();
      if (ref === "latest") {
        return reply({
          number: `0x${latestBlock.toString(16)}`,
          timestamp: `0x${latestTimestamp.toString(16)}`,
          hash: `0x${"aa".repeat(32)}`,
          parentHash: `0x${"bb".repeat(32)}`,
          baseFeePerGas: "0x3b9aca00",
          transactions: [],
        });
      }
      if (ref === "finalized") {
        return reply({
          number: `0x${finalizedBlock.toString(16)}`,
          timestamp: `0x${finalizedTimestamp.toString(16)}`,
          hash: `0x${"cc".repeat(32)}`,
          parentHash: `0x${"dd".repeat(32)}`,
          baseFeePerGas: "0x3b9aca00",
          transactions: [],
        });
      }
      const canonical = options.canonicalBlocks?.[ref];
      if (canonical !== undefined) {
        return reply({
          number: ref,
          timestamp: `0x${(canonical.timestamp ?? finalizedTimestamp).toString(16)}`,
          hash: canonical.hash,
          parentHash: `0x${"dd".repeat(32)}`,
          baseFeePerGas: "0x3b9aca00",
          transactions: canonical.transactions,
        });
      }
      return reply({
        number: ref,
        timestamp: `0x${finalizedTimestamp.toString(16)}`,
        hash: `0x${"cc".repeat(32)}`,
        parentHash: `0x${"dd".repeat(32)}`,
        baseFeePerGas: "0x3b9aca00",
        transactions: [],
      });
    }
    if (parsed.method === "eth_call") {
      const call = parsed.params?.[0] as { readonly to: string; readonly data: string };
      const to = call.to.toLowerCase();
      const data = call.data.toLowerCase();
      if (to === factory.toLowerCase()) {
        if (data === factoryRegistrar) return reply(addressWord(REGISTRAR_ADDR));
        if (data === factoryFee) return reply(addressWord(FEE_ADDR));
        if (data === factoryBindingDelay) return reply(uintWord(0n));
        if (data === factoryRotationDelay) return reply(uintWord(604800n));
        return reply(addressWord(vault));
      }
      if (to === vault.toLowerCase()) {
        if (data === escrowToken) return reply(addressWord(ASSET_ADDR));
        if (data === escrowOwner) return reply(addressWord(OWNER_ADDR));
        if (data === escrowFee) return reply(addressWord(FEE_ADDR));
        if (data === escrowFactory) return reply(addressWord(factory));
        if (data === escrowBindingDelay) return reply(uintWord(0n));
        if (data === escrowPurpose) return reply(uintWord(0n));
        if (data === escrowProjectId) return reply(PROJECT_WORD);
        if (data === escrowAuthority) return reply(addressWord(SIGNER_ADDR));
        if (data.startsWith(awardSelector)) {
          const aw = options.award ?? {
            actor: 101n,
            gross: 1_000_000n,
            fee: ordinaryFeeBase(1_000_000n),
            sourceDigest: "ab".repeat(32),
            committedAt: BigInt(BASE_NOW_SEC - 300),
            paid: false,
          };
          return reply(encodeAwardWords(aw));
        }
        if (data.startsWith(bindingSelector)) {
          const bn = options.binding ?? {
            destination: ZERO_ADDR,
            version: 0n,
            claimDigest: "00".repeat(32),
            activatesAt: 0n,
            cancelled: false,
          };
          return reply(encodeBindingWords(bn));
        }
      }
    }
    throw new Error(`unexpected RPC method: ${parsed.method} ${JSON.stringify(parsed.params)}`);
  };

  return { fetch, getSendRawCalls: () => sendRawCalls };
}

function makePin(codeSha256: string, override?: { readonly projectId?: string; readonly vault?: string; readonly bindingConsentNonceLimit?: 1 }) {
  return {
    network,
    chain: "base",
    chainId: "8453",
    projectId: override?.projectId ?? projectId,
    vault: override?.vault ?? VAULT_LOWER,
    asset: ASSET_ADDR,
    owner: OWNER_ADDR,
    identityAuthority: SIGNER_ADDR,
    feeRecipient: FEE_ADDR,
    deploymentTransaction: DEPLOY_TX,
    sourceCommit,
    codeSha256,
    factory: FACTORY_ADDR,
    factoryCodeSha256: codeSha256,
    registrar: REGISTRAR_ADDR,
    gasCeiling: "500000",
    bindingDelaySeconds: "0",
    ...(override?.bindingConsentNonceLimit === 1 ? { bindingConsentNonceLimit: 1 } : {}),
  };
}

function makeHarness(name: string, rpc: ReturnType<typeof makeMockRpcFetch>, pinOverride?: { readonly projectId?: string; readonly vault?: string; readonly bindingConsentNonceLimit?: 1 }) {
  return Effect.gen(function* () {
    const codeHash = yield* sha256Hex(hexToBytes(RUNTIME_CODE.slice(2))).pipe(Effect.provide(webCrypto));
    const mf = yield* Effect.acquireRelease(
      Effect.sync(() => startWorker({ d1: { PAYMENTS_DB: name } })),
      (started) => Effect.promise(() => started.dispose()),
    );
    const applied = yield* Effect.promise(() => migrate(mf, "PAYMENTS_DB", migrationsDir));
    const failed = applied.find((item) => item.error !== undefined);
    if (failed !== undefined) return yield* Effect.die(new Error(`migration ${failed.file} failed: ${failed.error}`));
    const db = yield* Effect.promise(() => database(mf, "PAYMENTS_DB"));
    const scratch = yield* Effect.acquireRelease(
      Effect.try(() => frozenCopy([])),
      (copy) => Effect.orDie(Effect.try(() => copy.dispose())),
    );
    const journalPath = `${scratch.root}/${name}.sqlite`;
    const pins = JSON.stringify([makePin(codeHash, pinOverride)]);
    const config = yield* attesterConfig(
      {
        SIGNER_STACK: "production",
        PAYMENT_RPC_URLS: JSON.stringify({ [network]: "https://rpc.example.test" }),
        SIGNER_PRIVATE_KEY: SIGNER_KEY,
      },
      pins,
    );
    const clock = settableClock(BASE_NOW_MS);
    const layer = Layer.mergeAll(
      webCrypto,
      d1(db),
      outboundVia({ fetch: rpc.fetch }),
      Layer.succeed(AttesterConfig, config),
      clock.layer,
      fileJournal(journalPath),
    );
    return { db, journalPath, config, layer, clock, pins };
  });
}

function seedContributorAndObligation(input: {
  readonly actor: string;
  readonly claimId: string;
  readonly claimDigest: string;
  readonly obligationId: string;
  readonly obligationProjectId?: string;
  readonly vault?: string;
  readonly sourceDigest?: string;
  readonly gross?: bigint;
  readonly consumedAt?: string;
  readonly challengeExpiresAt?: string;
  readonly consentExpiresAt?: bigint;
  readonly consentVault?: string;
  readonly poisonedConsentExpiresAt?: string;
}) {
  return Effect.gen(function* () {
    const db = yield* D1;
    const nowIso = new Date(BASE_NOW_MS).toISOString();
    const consumedAt = input.consumedAt ?? new Date(BASE_NOW_MS - 60_000).toISOString();
    const challengeExpiresAt = input.challengeExpiresAt ?? new Date(BASE_NOW_MS + 600_000).toISOString();
    const challengeId = `challenge-${input.claimId}`;
    const vault = input.vault ?? VAULT_LOWER;
    const gross = input.gross ?? 1_000_000n;
    const fee = ordinaryFeeBase(gross);
    const sourceDigest = input.sourceDigest ?? "ab".repeat(32);

    const message = paymentWalletMessage({
      actorId: input.actor,
      chain: "base",
      address: WALLET_ADDR,
      claimId: input.claimId,
      claimDigest: input.claimDigest,
      nonce: challengeId,
      expiresAt: challengeExpiresAt,
    });
    const walletSig = yield* Effect.promise(() => WALLET_ACCOUNT.signMessage({ message }));

    yield* db.batch([
      sql`INSERT INTO wallet_claims (id, github_user_id, github_login, wallet_address, source, source_body_sha256, observed_at, record_sha256, supersedes_claim_id, created_at, chain) VALUES (${input.claimId}, ${input.actor}, ${`user${input.actor}`}, ${WALLET_ADDR}, 'd1_registry', ${input.claimDigest}, ${nowIso}, ${input.claimDigest}, NULL, ${nowIso}, 'base')`,
      sql`INSERT INTO payment_wallet_challenges (id, claim_id, github_user_id, message, expires_at, consumed_at) VALUES (${challengeId}, ${input.claimId}, ${input.actor}, ${message}, ${challengeExpiresAt}, ${consumedAt})`,
      sql`INSERT INTO payment_wallet_authorizations (claim_id, github_user_id, authorized_at, challenge_id, signature) VALUES (${input.claimId}, ${input.actor}, ${consumedAt}, ${challengeId}, ${walletSig})`,
      sql`INSERT INTO payment_obligations (id, project_id, github_user_id, network, chain, vault, asset_address, asset_decimals, gross_base, fee_base, source_digest, state, created_at) VALUES (${input.obligationId}, ${input.obligationProjectId ?? projectId}, ${input.actor}, ${network}, 'base', ${vault}, ${ASSET_ADDR}, 6, ${gross.toString()}, ${fee.toString()}, ${sourceDigest}, 'reserved', ${nowIso})`,
    ]);

    if (input.poisonedConsentExpiresAt !== undefined) {
      yield* db.batch([
        sql`INSERT INTO payment_binding_authorizations (claim_id, github_user_id, network, vault, chain_id, expected_version, expires_at, signature, created_at) VALUES (${input.claimId}, ${input.actor}, ${network}, ${vault}, '8453', '0', ${input.poisonedConsentExpiresAt}, ${`0x${"12".repeat(65)}`}, ${nowIso})`,
      ]);
    }

    let consentSignature: Hex | undefined = undefined;
    if (input.consentExpiresAt !== undefined) {
      const typed = bindingTypedData(
        { chainId: 8453n, vault: VAULT_LOWER },
        {
          actor: BigInt(input.actor),
          destination: WALLET_ADDR,
          expectedVersion: 0n,
          claimDigest: `0x${input.claimDigest}` as Bytes32,
          expiresAt: input.consentExpiresAt,
        },
      );
      const sig = yield* Effect.promise(() => WALLET_ACCOUNT.signTypedData(typed));
      consentSignature = sig.toLowerCase() as Hex;
      yield* db.batch([
        sql`INSERT INTO payment_binding_authorizations (claim_id, github_user_id, network, vault, chain_id, expected_version, expires_at, signature, created_at) VALUES (${input.claimId}, ${input.actor}, ${network}, ${input.consentVault ?? vault}, '8453', '0', ${input.consentExpiresAt.toString()}, ${consentSignature}, ${nowIso})`,
      ]);
    }

    return {
      candidate: {
        obligationId: input.obligationId,
        network,
        vault,
        githubUserId: input.actor,
        claimId: input.claimId,
        claimDigest: input.claimDigest,
        destination: WALLET_ADDR,
        firstCreatedAt: nowIso,
      } satisfies BindingCandidate,
      consentSignature,
    };
  });
}

describe("settlement signer binding bounds", () => {
  it.effect(
    'reconcileStoredBinding retires on finalized revert and finalizes on canonical success (spec/settlement/signer.md, "A bind transaction retires only after its revert is finalized at the canonical block")',
    () =>
      Effect.scoped(
        Effect.gen(function* () {
        const actor = "101";
        const claimId = "claim-reorg-1";
        const claimDigest = "aa".repeat(32);
        const obligationId = `0x${"11".repeat(32)}`;
        const expiresAt = BigInt(BASE_NOW_SEC + 1800);
        const blockHash: Hex = `0x${"99".repeat(32)}`;
        const blockNumber = 180n;
        const blockHex = `0x${blockNumber.toString(16)}`;

        const typed = bindingTypedData(
          { chainId: 8453n, vault: VAULT_LOWER },
          {
            actor: 101n,
            destination: WALLET_ADDR,
            expectedVersion: 0n,
            claimDigest: `0x${claimDigest}` as Bytes32,
            expiresAt,
          },
        );
        const walletSig = (yield* Effect.promise(() => WALLET_ACCOUNT.signTypedData(typed))).toLowerCase() as Hex;
        const data = bindCalldata({
          actor: 101n,
          destination: WALLET_ADDR,
          expectedVersion: 0n,
          claimDigest: `0x${claimDigest}` as Bytes32,
          expiresAt,
          walletSignature: walletSig,
        });

        const tmpRpc = makeMockRpcFetch();
        const tmpHarness = yield* makeHarness("binding-reorg-tmp", tmpRpc);
        const { rawTx, txId } = yield* Effect.gen(function* () {
          const dep = yield* reviewedDeployment(network, VAULT_LOWER, "BindDestination");
          const acct = yield* attesterAccount(dep);
          const raw = yield* acct.sign({
            chainId: 8453,
            nonce: 1,
            gas: 120_000n,
            maxFeePerGas: 2_000_000_000n,
            maxPriorityFeePerGas: 1_000_000_000n,
            to: VAULT_LOWER,
            value: 0n,
            data,
          });
          const { readSignedType2 } = yield* Effect.promise(() => import("../src/chain/evm/transactions.ts"));
          const parsed = readSignedType2(raw)!;
          return { rawTx: raw, txId: parsed.id };
        }).pipe(Effect.provide(tmpHarness.layer));

        const fingerprint = textDigest(
          JSON.stringify(["8453", VAULT_LOWER, actor, claimId, claimDigest, WALLET_ADDR, "0"]),
        );
        const key = `${STORED_BINDING}${fingerprint.slice(2)}`;
        const attempt: Attempt = {
          obligationId,
          network,
          vault: VAULT_LOWER,
          fingerprint,
          rawTransaction: rawTx,
          transactionId: txId,
        };

        const rpcReorgToRevert = makeMockRpcFetch({
          finalizedBlock: 190n,
          receipts: [
            { status: "0x1", blockNumber, blockHash, transactionHash: txId },
            { status: "0x0", blockNumber, blockHash, transactionHash: txId },
          ],
          canonicalBlocks: {
            [blockHex]: { hash: blockHash, transactions: [txId] },
          },
        });
        const h1 = yield* makeHarness("binding-reorg-revert", rpcReorgToRevert);
        const stateAfterRevert = yield* Effect.gen(function* () {
          yield* createJournal();
          const scope = ordinaryScope;
          yield* within(scope, (entries) =>
            Effect.gen(function* () {
              yield* entries.put(key, attempt);
              yield* addPending(entries, key);
            }),
          );
          const res = yield* reconcileStoredBinding(scope, ordinaryTables, key);
          const loaded = yield* within(scope, (entries) => loadBinding(entries, key));
          const revArchive = yield* within(scope, (entries) => entries.get(revertedKey(key, txId)));
          const activeSlot = yield* within(scope, (entries) => entries.get(key));
          return { res, phase: loaded?.state.phase, revArchive, activeSlot };
        }).pipe(Effect.provide(h1.layer));

        assert.strictEqual(stateAfterRevert.res.settled, true);
        assert.strictEqual(stateAfterRevert.phase, "Retired");
        assert.isDefined(stateAfterRevert.revArchive);
        assert.strictEqual(stateAfterRevert.activeSlot, null);

        const rpcReorgToSuccess = makeMockRpcFetch({
          finalizedBlock: 190n,
          receipts: [
            { status: "0x0", blockNumber, blockHash, transactionHash: txId },
            { status: "0x1", blockNumber, blockHash, transactionHash: txId },
          ],
          canonicalBlocks: {
            [blockHex]: { hash: blockHash, transactions: [txId] },
          },
        });
        const h2 = yield* makeHarness("binding-reorg-success", rpcReorgToSuccess);
        const stateAfterSuccess = yield* Effect.gen(function* () {
          yield* createJournal();
          const scope = ordinaryScope;
          yield* within(scope, (entries) =>
            Effect.gen(function* () {
              yield* entries.put(key, attempt);
              yield* addPending(entries, key);
            }),
          );
          const res = yield* reconcileStoredBinding(scope, ordinaryTables, key);
          const loaded = yield* within(scope, (entries) => loadBinding(entries, key));
          return { res, phase: loaded?.state.phase };
        }).pipe(Effect.provide(h2.layer));

        assert.strictEqual(stateAfterSuccess.res.settled, true);
        assert.strictEqual(stateAfterSuccess.phase, "Bound");
        }),
      ),
    30_000,
  );

  it.effect(
    `authorizeStoredBroadcast rejects on-chain clock expiry and projectId mismatch before rebroadcast (spec/settlement/bindingAuthority.md, "Only the current authority binds, for the current version and before expiry, with the wallet's own signature")`,
    () =>
      Effect.scoped(
        Effect.gen(function* () {
        const actor = "102";
        const claimId = "claim-rebroadcast-1";
        const claimDigest = "bb".repeat(32);
        const obligationId = `0x${"22".repeat(32)}`;
        const expiresAt = BigInt(BASE_NOW_SEC + 1200);

        const typed = bindingTypedData(
          { chainId: 8453n, vault: VAULT_LOWER },
          {
            actor: 102n,
            destination: WALLET_ADDR,
            expectedVersion: 0n,
            claimDigest: `0x${claimDigest}` as Bytes32,
            expiresAt,
          },
        );
        const walletSig = (yield* Effect.promise(() => WALLET_ACCOUNT.signTypedData(typed))).toLowerCase() as Hex;
        const data = bindCalldata({
          actor: 102n,
          destination: WALLET_ADDR,
          expectedVersion: 0n,
          claimDigest: `0x${claimDigest}` as Bytes32,
          expiresAt,
          walletSignature: walletSig,
        });

        const rpcClockAhead = makeMockRpcFetch({
          latestTimestamp: BASE_NOW_SEC + 2000,
          finalizedTimestamp: BASE_NOW_SEC + 500,
          receipts: [null],
          award: {
            actor: 102n,
            gross: 1_000_000n,
            fee: ordinaryFeeBase(1_000_000n),
            sourceDigest: "ab".repeat(32),
            committedAt: BigInt(BASE_NOW_SEC - 300),
            paid: false,
          },
        });
        const h1 = yield* makeHarness("binding-clock-ahead", rpcClockAhead);
        const errClock = yield* Effect.gen(function* () {
          yield* seedContributorAndObligation({
            actor,
            claimId,
            claimDigest,
            obligationId,
            consentExpiresAt: expiresAt,
          });
          const dep = yield* reviewedDeployment(network, VAULT_LOWER, "BindDestination");
          const acct = yield* attesterAccount(dep);
          const rawTx = yield* acct.sign({
            chainId: 8453,
            nonce: 1,
            gas: 120_000n,
            maxFeePerGas: 2_000_000_000n,
            maxPriorityFeePerGas: 1_000_000_000n,
            to: VAULT_LOWER,
            value: 0n,
            data,
          });
          const { readSignedType2 } = yield* Effect.promise(() => import("../src/chain/evm/transactions.ts"));
          const txId = readSignedType2(rawTx)!.id;
          const fingerprint = textDigest(
            JSON.stringify(["8453", VAULT_LOWER, actor, claimId, claimDigest, WALLET_ADDR, "0"]),
          );
          const key = `${STORED_BINDING}${fingerprint.slice(2)}`;
          yield* createJournal();
          const scope = ordinaryScope;
          yield* within(scope, (entries) =>
            Effect.gen(function* () {
              yield* entries.put(key, {
                obligationId,
                network,
                vault: VAULT_LOWER,
                fingerprint,
                rawTransaction: rawTx,
                transactionId: txId,
              } satisfies Attempt);
              yield* addPending(entries, key);
            }),
          );
          return yield* Effect.flip(reconcileStoredBinding(scope, ordinaryTables, key));
        }).pipe(Effect.provide(h1.layer));

        assert.instanceOf(errClock, AttemptHeld);
        assert.strictEqual(errClock.reason, "The authority in force cannot bind this consent");
        assert.strictEqual(rpcClockAhead.getSendRawCalls(), 0);

        const rpcWrongProject = makeMockRpcFetch({
          latestTimestamp: BASE_NOW_SEC,
          finalizedTimestamp: BASE_NOW_SEC - 60,
          receipts: [null],
          award: {
            actor: 102n,
            gross: 1_000_000n,
            fee: ordinaryFeeBase(1_000_000n),
            sourceDigest: "ab".repeat(32),
            committedAt: BigInt(BASE_NOW_SEC - 300),
            paid: false,
          },
        });
        const h2 = yield* makeHarness("binding-wrong-project", rpcWrongProject);
        const errProject = yield* Effect.gen(function* () {
          yield* seedContributorAndObligation({
            actor,
            claimId,
            claimDigest,
            obligationId,
            obligationProjectId: otherProjectId,
            consentExpiresAt: expiresAt,
          });
          const dep = yield* reviewedDeployment(network, VAULT_LOWER, "BindDestination");
          const acct = yield* attesterAccount(dep);
          const rawTx = yield* acct.sign({
            chainId: 8453,
            nonce: 1,
            gas: 120_000n,
            maxFeePerGas: 2_000_000_000n,
            maxPriorityFeePerGas: 1_000_000_000n,
            to: VAULT_LOWER,
            value: 0n,
            data,
          });
          const { readSignedType2 } = yield* Effect.promise(() => import("../src/chain/evm/transactions.ts"));
          const txId = readSignedType2(rawTx)!.id;
          const fingerprint = textDigest(
            JSON.stringify(["8453", VAULT_LOWER, actor, claimId, claimDigest, WALLET_ADDR, "0"]),
          );
          const key = `${STORED_BINDING}${fingerprint.slice(2)}`;
          yield* createJournal();
          const scope = ordinaryScope;
          yield* within(scope, (entries) =>
            Effect.gen(function* () {
              yield* entries.put(key, {
                obligationId,
                network,
                vault: VAULT_LOWER,
                fingerprint,
                rawTransaction: rawTx,
                transactionId: txId,
              } satisfies Attempt);
              yield* addPending(entries, key);
            }),
          );
          return yield* Effect.flip(reconcileStoredBinding(scope, ordinaryTables, key));
        }).pipe(Effect.provide(h2.layer));

        assert.instanceOf(errProject, AttemptHeld);
        assert.strictEqual(errProject.reason, "Reviewed project deployment mismatch");
        assert.strictEqual(rpcWrongProject.getSendRawCalls(), 0);
        }),
      ),
    30_000,
  );

  it.effect(
    'registryAuthorization rejects lexicographically-smaller expired challenges and storedConsent ignores poisoned expires_at while matching mixed-case vault (spec/backend/bindingConsent.md, "Execution may use only the latest unexpired consent for the current claim and version")',
    () =>
      Effect.scoped(
        Effect.gen(function* () {
        const rpc1 = makeMockRpcFetch();
        const h1 = yield* makeHarness("binding-lex-expiry", rpc1);
        const lexErr = yield* Effect.gen(function* () {
          const seeded = yield* seedContributorAndObligation({
            actor: "103",
            claimId: "claim-lex-1",
            claimDigest: "cc".repeat(32),
            obligationId: `0x${"33".repeat(32)}`,
            consumedAt: "2026-12-14T10:00:00.500Z",
            challengeExpiresAt: "2026-12-14T10:00:00Z",
          });
          return yield* Effect.flip(registryAuthorization(ordinaryTables, seeded.candidate, "base"));
        }).pipe(Effect.provide(h1.layer));

        assert.instanceOf(lexErr, AttemptHeld);

        const rpc2 = makeMockRpcFetch({
          receipts: [null],
          award: {
            actor: 104n,
            gross: 1_000_000n,
            fee: ordinaryFeeBase(1_000_000n),
            sourceDigest: "ab".repeat(32),
            committedAt: BigInt(BASE_NOW_SEC - 300),
            paid: false,
          },
          onSendRaw: (raw) => raw,
        });
        const h2 = yield* makeHarness("binding-poison-consent", rpc2);
        const res = yield* Effect.gen(function* () {
          const expiresAt = BigInt(BASE_NOW_SEC + 1800);
          const seeded = yield* seedContributorAndObligation({
            actor: "104",
            claimId: "claim-poison-1",
            claimDigest: "dd".repeat(32),
            obligationId: `0x${"44".repeat(32)}`,
            consentExpiresAt: expiresAt,
            consentVault: VAULT_MIXED,
            poisonedConsentExpiresAt: "9999999999abc",
          });
          const cfg = yield* AttesterConfig;
          const found = yield* bindingCandidates(ordinaryTables, cfg.pins);
          return { foundCount: found.length, candidate: seeded.candidate };
        }).pipe(Effect.provide(h2.layer));

        assert.strictEqual(res.foundCount, 1);

        const { readSignedType2 } = yield* Effect.promise(() => import("../src/chain/evm/transactions.ts"));
        const rpc3 = makeMockRpcFetch({
          receipts: [null],
          award: {
            actor: 104n,
            gross: 1_000_000n,
            fee: ordinaryFeeBase(1_000_000n),
            sourceDigest: "ab".repeat(32),
            committedAt: BigInt(BASE_NOW_SEC - 300),
            paid: false,
          },
          onSendRaw: (raw) => readSignedType2(raw)!.id,
        });
        const h3 = yield* makeHarness("binding-poison-submit", rpc3);
        const outcome = yield* Effect.gen(function* () {
          const expiresAt = BigInt(BASE_NOW_SEC + 1800);
          const seeded = yield* seedContributorAndObligation({
            actor: "104",
            claimId: "claim-poison-2",
            claimDigest: "de".repeat(32),
            obligationId: `0x${"45".repeat(32)}`,
            consentExpiresAt: expiresAt,
            consentVault: VAULT_MIXED,
            poisonedConsentExpiresAt: "9999999999999999999999",
          });
          yield* createJournal();
          const scope = ordinaryScope;
          return yield* bindStoredDestination(scope, ordinaryTables, seeded.candidate);
        }).pipe(Effect.provide(h3.layer));

        assert.strictEqual(outcome.state, "submitted");
        assert.strictEqual(rpc3.getSendRawCalls(), 1);
        }),
      ),
    30_000,
  );

  it.effect(
    'rankedCandidates sanitizes non-finite checked timestamps and bindStoredDestination rejects zero destination (spec/settlement/signer.md, "Each attester run tries at most ten bindings, least recently checked first, then by first reserved obligation, actor and claim")',
    () =>
      Effect.scoped(
        Effect.gen(function* () {
        const rpc = makeMockRpcFetch();
        const h = yield* makeHarness("binding-rank-zero", rpc);
        const result = yield* Effect.gen(function* () {
          yield* createJournal();
          const scope = ordinaryScope;
          const mkCandidate = (id: string, actor: string, createdAt: string): BindingCandidate => ({
            obligationId: `0x${id.padStart(64, "0")}`,
            network,
            vault: VAULT_LOWER,
            githubUserId: actor,
            claimId: `claim-${id}`,
            claimDigest: "aa".repeat(32),
            destination: WALLET_ADDR,
            firstCreatedAt: createdAt,
          });

          const lateChecked = mkCandidate("1", "10", "2026-12-01T00:00:00.000Z");
          const invalidDate = mkCandidate("2", "20", "not-a-timestamp");
          const earlyChecked = mkCandidate("3", "30", "2026-12-01T00:00:00.000Z");
          const negativeChecked = mkCandidate("4", "40", "2026-12-02T00:00:00.000Z");
          const freshValid = mkCandidate("5", "50", "2026-12-01T00:00:00.000Z");

          yield* within(scope, (entries) =>
            Effect.gen(function* () {
              yield* entries.put(checkedKey(network, VAULT_LOWER, "10"), 5000);
              yield* entries.put(checkedKey(network, VAULT_LOWER, "30"), 1000);
              yield* entries.put(checkedKey(network, VAULT_LOWER, "40"), -9999);
            }),
          );

          const ordered = yield* rankedCandidates(scope, [
            lateChecked,
            invalidDate,
            earlyChecked,
            negativeChecked,
            freshValid,
          ]);

          const zeroErr = yield* Effect.flip(
            bindStoredDestination(scope, ordinaryTables, {
              ...freshValid,
              destination: ZERO_ADDR,
            }),
          );

          return {
            ids: ordered.map((c) => c.githubUserId),
            zeroErr,
          };
        }).pipe(Effect.provide(h.layer));

        assert.deepStrictEqual(result.ids, ["50", "40", "20", "30", "10"]);
        assert.instanceOf(result.zeroErr, AttemptHeld);
        assert.strictEqual(result.zeroErr.reason, "Invalid payout request");
        }),
      ),
    30_000,
  );
});
