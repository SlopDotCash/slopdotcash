// spec/settlement/prizeSigner.md, "Story: Sign a ready prize award list once"; spec/settlement/prizeSigner.md, "Only the live split signer signs, and never with the identity authority's key"; spec/settlement/prizeSigner.md, "A list is signed only after the window ends, for the next round or batch, while the contract can still take it"
import { createHash } from "node:crypto";
import { HttpClient, HttpClientResponse } from "effect/http";
import type { D1Database } from "@repo/platform/bindings";
import type { ReviewedPrizeFactory } from "@repo/platform/chain/reviewed";
import { ConfigInvalid } from "@repo/platform/config";
import { webCrypto } from "@repo/platform/crypto";
import { D1, d1, sql } from "@repo/platform/d1";
import { fileJournal } from "@repo/platform/journal";
import { database, migrate, startWorker } from "@repo/platform/testing";
import { frozenCopy } from "@repo/platform/testing/frozen";
import { migrationsDir } from "@repo/platform/testing/paths";
import { Effect, Layer } from "effect";
import { describe, expect, it } from "vitest";
import { type Bytes32, type EvmAddress, type Hex } from "../src/chain/evm/abi.ts";
import { prizeFactoryGetter, prizeVaultGetter, prizeVaultsCall } from "../src/chain/evm/prizeFactory.ts";
import { PRIZE_FREE_BALANCE_CALL, PRIZE_SPLIT_CALL, PRIZE_SPLIT_CHUNKS_CALL, consumedSourceCall } from "../src/chain/evm/prizeState.ts";
import { signerAddress } from "../src/signer/prizeChecks.ts";
import { type PrizeSignerEnv, signReadyLists } from "../src/signer/prizeSigner.vibe";

const NETWORK = "base-mainnet";
const CHAIN_ID_HEX = "0x2105";
const RPC_URL = "https://rpc.prize-signer.test";
const SOURCE_COMMIT = "5fd4a522394c80826e8eb446f480ee3062c319ea";
const PROJECT_ID = "11111111-2222-4333-8444-555555555555";

const SPLIT_SIGNER_KEY: Hex = `0x${"11".repeat(32)}`;
const REVIEWED_AUTHORITY_KEY: Hex = `0x${"22".repeat(32)}`;
const LIVE_AUTHORITY_KEY: Hex = `0x${"33".repeat(32)}`;

const SPLIT_SIGNER = signerAddress(SPLIT_SIGNER_KEY) as EvmAddress;
const REVIEWED_AUTHORITY = signerAddress(REVIEWED_AUTHORITY_KEY) as EvmAddress;
const LIVE_AUTHORITY = signerAddress(LIVE_AUTHORITY_KEY) as EvmAddress;

const FACTORY = "0x446604d5c3cc99c60cce3d5c4357bc60f5b45993" as EvmAddress;
const DEPLOYER = "0x5555555555555555555555555555555555555555" as EvmAddress;
const REGISTRAR = "0x31c7f14ac73f80589e73cfb82f45190111988f4b" as EvmAddress;
const FEE_RECIPIENT = "0xbca4736f59d03f07cfac9415a5936fecb06b2ea7" as EvmAddress;
const OWNER = "0x6666666666666666666666666666666666666666" as EvmAddress;
const ASSET = "0x7777777777777777777777777777777777777777" as EvmAddress;
const VAULT_A = "0x8888888888888888888888888888888888888888" as EvmAddress;
const VAULT_B = "0x9999999999999999999999999999999999999999" as EvmAddress;
const PRIZE_ID_A = `0x${"a1".repeat(32)}` as Bytes32;
const PRIZE_ID_B = `0x${"b2".repeat(32)}` as Bytes32;
const SOURCE_A = `0x${"c1".repeat(32)}` as Bytes32;
const SOURCE_B = `0x${"c2".repeat(32)}` as Bytes32;

const FACTORY_CODE = "0x60016002" as Hex;
const DEPLOYER_CODE = "0x60036004" as Hex;
const VAULT_CODE = "0x6005600660076008" as Hex;
const WINDOW_START = 1_700_000_000n;
const WINDOW_END = 1_700_001_000n;
const PAYOUT_DEADLINE = WINDOW_END + 30n * 86_400n;
const FINALIZED_TIME = 1_700_002_000;
const FREE_BALANCE = 5_000_000n;

function sha256HexOf(hex: Hex): string {
  return createHash("sha256").update(Buffer.from(hex.slice(2), "hex")).digest("hex");
}

function wordAddress(addr: string): Hex {
  return `0x${addr.slice(2).toLowerCase().padStart(64, "0")}`;
}

function wordUint(value: bigint): Hex {
  return `0x${value.toString(16).padStart(64, "0")}`;
}

function concatWords(words: ReadonlyArray<Hex>): Hex {
  return `0x${words.map((word) => word.slice(2)).join("")}`;
}

function upperAddress(addr: EvmAddress): EvmAddress {
  return `0x${addr.slice(2).toUpperCase()}` as EvmAddress;
}

const BASE_REVIEW: ReviewedPrizeFactory = {
  network: NETWORK,
  sourceCommit: SOURCE_COMMIT,
  factory: FACTORY,
  factoryCodeSha256: sha256HexOf(FACTORY_CODE),
  deployerCodeSha256: sha256HexOf(DEPLOYER_CODE),
  vaultCodeSha256: sha256HexOf(VAULT_CODE),
  vaultImmutableRegions: [],
  registrar: REGISTRAR,
  identityAuthority: REVIEWED_AUTHORITY,
  splitSigner: SPLIT_SIGNER,
  feeRecipient: FEE_RECIPIENT,
  bindingDelaySeconds: 0n,
};

function pinFor(vault: EvmAddress, prizeId: Bytes32, overrides: Readonly<Record<string, unknown>> = {}): Readonly<Record<string, unknown>> {
  return {
    network: NETWORK,
    chain: "base",
    chainId: "8453",
    projectId: PROJECT_ID,
    vault,
    asset: ASSET,
    owner: OWNER,
    identityAuthority: REVIEWED_AUTHORITY,
    feeRecipient: FEE_RECIPIENT,
    deploymentTransaction: `0x${"1".repeat(64)}`,
    sourceCommit: SOURCE_COMMIT,
    codeSha256: BASE_REVIEW.vaultCodeSha256,
    factory: FACTORY,
    factoryCodeSha256: BASE_REVIEW.factoryCodeSha256,
    registrar: REGISTRAR,
    gasCeiling: "500000",
    bindingDelaySeconds: "0",
    kind: "prize",
    prizeId,
    splitSigner: SPLIT_SIGNER,
    ...overrides,
  };
}

interface MockChainState {
  readonly finalizedNumber: bigint;
  readonly latestNumber: bigint;
  readonly finalizedTimestamp: number;
  readonly latestTimestamp: number;
  readonly liveIdentityAuthority: EvmAddress;
  readonly liveSplitSigner: EvmAddress;
  readonly vaults: Readonly<Record<string, Bytes32>>;
}

function mockEvmHttp(state: MockChainState) {
  const zeroHash: Hex = `0x${"0".repeat(64)}`;
  const blockJson = (num: bigint, ts: number) => ({
    number: `0x${num.toString(16)}`,
    hash: `0x${num.toString(16).padStart(64, "a")}`,
    parentHash: zeroHash,
    timestamp: `0x${ts.toString(16)}`,
    transactions: [],
  });

  const handleCall = (to: string, data: string): Hex => {
    const target = to.toLowerCase();
    const calldata = data.toLowerCase();
    if (target === FACTORY) {
      if (calldata === prizeFactoryGetter("deployer")) return wordAddress(DEPLOYER);
      if (calldata === prizeFactoryGetter("registrar")) return wordAddress(REGISTRAR);
      if (calldata === prizeFactoryGetter("feeRecipient")) return wordAddress(FEE_RECIPIENT);
      if (calldata === prizeFactoryGetter("identityAuthority")) return wordAddress(state.liveIdentityAuthority);
      if (calldata === prizeFactoryGetter("splitSigner")) return wordAddress(state.liveSplitSigner);
      if (calldata === prizeFactoryGetter("bindingDelay")) return wordUint(0n);
      if (calldata === prizeFactoryGetter("frozen")) return wordUint(0n);
      for (const [vault, prizeId] of Object.entries(state.vaults)) {
        if (calldata === prizeVaultsCall(OWNER, prizeId)) return wordAddress(vault);
      }
    }
    const prizeId = state.vaults[target];
    if (prizeId !== undefined) {
      if (calldata === prizeVaultGetter("factory")) return wordAddress(FACTORY);
      if (calldata === prizeVaultGetter("token")) return wordAddress(ASSET);
      if (calldata === prizeVaultGetter("owner")) return wordAddress(OWNER);
      if (calldata === prizeVaultGetter("feeRecipient")) return wordAddress(FEE_RECIPIENT);
      if (calldata === prizeVaultGetter("prizeId")) return prizeId;
      if (calldata === prizeVaultGetter("bindingDelay")) return wordUint(0n);
      if (calldata === prizeVaultGetter("rule")) return wordUint(0n);
      if (calldata === prizeVaultGetter("windowStart")) return wordUint(WINDOW_START);
      if (calldata === prizeVaultGetter("windowEnd")) return wordUint(WINDOW_END);
      if (calldata === prizeVaultGetter("payoutDeadline")) return wordUint(PAYOUT_DEADLINE);
      if (calldata === prizeVaultGetter("identityAuthority")) return wordAddress(state.liveIdentityAuthority);
      if (calldata === prizeVaultGetter("splitSigner")) return wordAddress(state.liveSplitSigner);
      if (calldata === PRIZE_SPLIT_CALL) {
        return concatWords([zeroHash, wordUint(0n), wordUint(0n), wordUint(0n), wordUint(0n), wordUint(0n), wordUint(0n)]);
      }
      if (calldata === PRIZE_SPLIT_CHUNKS_CALL) {
        return concatWords([wordUint(0n), wordUint(0n), wordUint(0n)]);
      }
      if (calldata === PRIZE_FREE_BALANCE_CALL) return wordUint(FREE_BALANCE);
      if (calldata === consumedSourceCall(SOURCE_A) || calldata === consumedSourceCall(SOURCE_B)) return wordUint(0n);
    }
    return "0x";
  };

  return Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) =>
      Effect.sync(() => {
        const raw = request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "{}";
        const parsed = JSON.parse(raw) as { readonly id?: number; readonly method?: string; readonly params?: ReadonlyArray<unknown> };
        const id = parsed.id ?? 1;
        const params = parsed.params ?? [];
        let result: unknown = null;
        if (parsed.method === "eth_chainId") result = CHAIN_ID_HEX;
        else if (parsed.method === "eth_getBlockByNumber") {
          result = params[0] === "latest"
            ? blockJson(state.latestNumber, state.latestTimestamp)
            : blockJson(state.finalizedNumber, state.finalizedTimestamp);
        } else if (parsed.method === "eth_getCode") {
          const addr = typeof params[0] === "string" ? params[0].toLowerCase() : "";
          if (addr === FACTORY) result = FACTORY_CODE;
          else if (addr === DEPLOYER) result = DEPLOYER_CODE;
          else if (state.vaults[addr] !== undefined) result = VAULT_CODE;
          else result = "0x";
        } else if (parsed.method === "eth_call") {
          const call = params[0] as { readonly to: string; readonly data: string };
          result = handleCall(call.to, call.data);
        }
        return HttpClientResponse.fromWeb(
          request,
          new Response(JSON.stringify({ jsonrpc: "2.0", id, result }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        );
      }),
    ),
  );
}

async function withHarness<A>(run: (db: D1Database, journalPath: string) => Promise<A>): Promise<A> {
  const mf = startWorker({ d1: { PAYMENTS_DB: "prize-signer-bounds" } });
  const scratch = frozenCopy([]);
  try {
    const failed = (await migrate(mf, "PAYMENTS_DB", migrationsDir)).find((applied) => applied.error !== undefined);
    if (failed !== undefined) throw new Error(`migration ${failed.file} failed`);
    const db = await database(mf, "PAYMENTS_DB");
    return await run(db, `${scratch.root}/journal.sqlite`);
  } finally {
    await mf.dispose();
    scratch.dispose();
  }
}

async function insertReadyRow(db: D1Database, id: string, vault: EvmAddress, source: Bytes32) {
  const entries = JSON.stringify([{ actorId: "501", gross: "1000000", sourceDigest: source }]);
  await Effect.runPromise(
    Effect.provide(
      Effect.gen(function* () {
        const conn = yield* D1;
        yield* conn.run(
          sql`INSERT INTO prize_award_lists (id, network, vault, kind, sequence, entries, excluded_actor_ids, total, count, status, created_at) VALUES (${id}, ${NETWORK}, ${vault}, 'split', 1, ${entries}, '[]', '1000000', 1, 'ready', '2026-12-14T00:00:00Z')`,
        );
      }),
      d1(db),
    ),
  );
}

async function readRowState(db: D1Database, id: string) {
  return await Effect.runPromise(
    Effect.provide(
      Effect.gen(function* () {
        const conn = yield* D1;
        const rows = yield* conn.all(sql`SELECT status, refusal, signer FROM prize_award_lists WHERE id = ${id}`);
        return rows[0] as { readonly status: string; readonly refusal: string | null; readonly signer: string | null } | undefined;
      }),
      d1(db),
    ),
  );
}

async function runSigner(db: D1Database, journalPath: string, state: MockChainState, env: PrizeSignerEnv, reviews: ReadonlyArray<ReviewedPrizeFactory>) {
  const services = Layer.mergeAll(d1(db), fileJournal(journalPath), webCrypto, mockEvmHttp(state));
  return await Effect.runPromise(Effect.result(Effect.provide(signReadyLists(env, reviews), services)));
}

describe(`EVM prize signer fail-closed bounds (spec/settlement/prizeSigner.md, "Story: Sign a ready prize award list once"; spec/settlement/prizeSigner.md, "Only the live split signer signs, and never with the identity authority's key"; spec/settlement/prizeSigner.md, "A list is signed only after the window ends, for the next round or batch, while the contract can still take it")`, () => {
  it("blocks checksummed reviewed identity authority keys, rejects duplicate reviewed factories and lagging latest heads, while healthy runs sign", async () => {
    await withHarness(async (db, journalPath) => {
      await insertReadyRow(db, "list-auth", VAULT_A, SOURCE_A);
      const baseState: MockChainState = {
        finalizedNumber: 100n,
        latestNumber: 100n,
        finalizedTimestamp: FINALIZED_TIME,
        latestTimestamp: FINALIZED_TIME,
        liveIdentityAuthority: LIVE_AUTHORITY,
        liveSplitSigner: SPLIT_SIGNER,
        vaults: { [VAULT_A]: PRIZE_ID_A },
      };
      const pinsJson = JSON.stringify([pinFor(VAULT_A, PRIZE_ID_A)]);
      const rpcUrlsJson = JSON.stringify({ [NETWORK]: RPC_URL });

      const checksummedReview: ReviewedPrizeFactory = {
        ...BASE_REVIEW,
        factory: upperAddress(FACTORY),
        identityAuthority: upperAddress(REVIEWED_AUTHORITY),
      };
      const reviewedAuthRun = await runSigner(
        db,
        journalPath,
        baseState,
        { PAYMENT_NETWORK: NETWORK, PAYMENT_DEPLOYMENTS: pinsJson, PAYMENT_RPC_URLS: rpcUrlsJson, SPLIT_SIGNER_PRIVATE_KEY: REVIEWED_AUTHORITY_KEY },
        [checksummedReview],
      );
      expect(reviewedAuthRun._tag).toBe("Success");
      if (reviewedAuthRun._tag === "Success") {
        expect(reviewedAuthRun.success.signed).toBe(0);
        expect(reviewedAuthRun.success.refused).toBe(0);
        expect(reviewedAuthRun.success.waiting).toBe(1);
        expect(reviewedAuthRun.success.failures).toEqual([`${VAULT_A}: signer_is_identity_authority`]);
      }
      expect(await readRowState(db, "list-auth")).toEqual({ status: "ready", refusal: null, signer: null });

      const dupReviewRun = await runSigner(
        db,
        journalPath,
        baseState,
        { PAYMENT_NETWORK: NETWORK, PAYMENT_DEPLOYMENTS: pinsJson, PAYMENT_RPC_URLS: rpcUrlsJson, SPLIT_SIGNER_PRIVATE_KEY: SPLIT_SIGNER_KEY },
        [BASE_REVIEW, { ...BASE_REVIEW, identityAuthority: LIVE_AUTHORITY }],
      );
      expect(dupReviewRun._tag).toBe("Success");
      if (dupReviewRun._tag === "Success") {
        expect(dupReviewRun.success.signed).toBe(0);
        expect(dupReviewRun.success.waiting).toBe(1);
        expect(dupReviewRun.success.failures).toEqual([`${VAULT_A}: ambiguous_reviewed_factory`]);
      }
      expect(await readRowState(db, "list-auth")).toEqual({ status: "ready", refusal: null, signer: null });

      const laggingRun = await runSigner(
        db,
        journalPath,
        { ...baseState, finalizedNumber: 100n, latestNumber: 99n },
        { PAYMENT_NETWORK: NETWORK, PAYMENT_DEPLOYMENTS: pinsJson, PAYMENT_RPC_URLS: rpcUrlsJson, SPLIT_SIGNER_PRIVATE_KEY: SPLIT_SIGNER_KEY },
        [BASE_REVIEW],
      );
      expect(laggingRun._tag).toBe("Success");
      if (laggingRun._tag === "Success") {
        expect(laggingRun.success.signed).toBe(0);
        expect(laggingRun.success.waiting).toBe(1);
        expect(laggingRun.success.failures).toEqual([`${VAULT_A}: prize_state_unreadable`]);
      }
      expect(await readRowState(db, "list-auth")).toEqual({ status: "ready", refusal: null, signer: null });

      const healthyRun = await runSigner(
        db,
        journalPath,
        baseState,
        { PAYMENT_NETWORK: NETWORK, PAYMENT_DEPLOYMENTS: pinsJson, PAYMENT_RPC_URLS: rpcUrlsJson, SPLIT_SIGNER_PRIVATE_KEY: SPLIT_SIGNER_KEY },
        [BASE_REVIEW],
      );
      expect(healthyRun._tag).toBe("Success");
      if (healthyRun._tag === "Success") {
        expect(healthyRun.success).toEqual({ signed: 1, refused: 0, waiting: 0, failures: [] });
      }
      expect(await readRowState(db, "list-auth")).toEqual({ status: "signed", refusal: null, signer: SPLIT_SIGNER });
    });
  });

  it("refuses vaults with duplicate or conflicting deployment pins without blocking healthy vaults", async () => {
    await withHarness(async (db, journalPath) => {
      await insertReadyRow(db, "list-a", VAULT_A, SOURCE_A);
      await insertReadyRow(db, "list-b", VAULT_B, SOURCE_B);
      const state: MockChainState = {
        finalizedNumber: 100n,
        latestNumber: 100n,
        finalizedTimestamp: FINALIZED_TIME,
        latestTimestamp: FINALIZED_TIME,
        liveIdentityAuthority: LIVE_AUTHORITY,
        liveSplitSigner: SPLIT_SIGNER,
        vaults: { [VAULT_A]: PRIZE_ID_A, [VAULT_B]: PRIZE_ID_B },
      };
      const pinsJson = JSON.stringify([
        pinFor(VAULT_A, PRIZE_ID_A),
        pinFor(upperAddress(VAULT_A), PRIZE_ID_B),
        pinFor(VAULT_B, PRIZE_ID_B),
      ]);
      const result = await runSigner(
        db,
        journalPath,
        state,
        { PAYMENT_NETWORK: NETWORK, PAYMENT_DEPLOYMENTS: pinsJson, PAYMENT_RPC_URLS: JSON.stringify({ [NETWORK]: RPC_URL }), SPLIT_SIGNER_PRIVATE_KEY: SPLIT_SIGNER_KEY },
        [BASE_REVIEW],
      );
      expect(result._tag).toBe("Success");
      if (result._tag === "Success") {
        expect(result.success).toEqual({ signed: 1, refused: 0, waiting: 1, failures: [`${VAULT_A}: ambiguous_prize_pin`] });
      }
      expect(await readRowState(db, "list-a")).toEqual({ status: "ready", refusal: null, signer: null });
      expect(await readRowState(db, "list-b")).toEqual({ status: "signed", refusal: null, signer: SPLIT_SIGNER });
    });
  });

  it("rejects non-HTTP RPC URLs and hostile env or review carriers with ConfigInvalid while accepting null-prototype and multi-part deployment pins", async () => {
    await withHarness(async (db, journalPath) => {
      await insertReadyRow(db, "list-null-proto", VAULT_A, SOURCE_A);
      const state: MockChainState = {
        finalizedNumber: 100n,
        latestNumber: 100n,
        finalizedTimestamp: FINALIZED_TIME,
        latestTimestamp: FINALIZED_TIME,
        liveIdentityAuthority: LIVE_AUTHORITY,
        liveSplitSigner: SPLIT_SIGNER,
        vaults: { [VAULT_A]: PRIZE_ID_A },
      };
      const validPins = JSON.stringify([pinFor(VAULT_A, PRIZE_ID_A)]);

      for (const badUrl of ["   ", "ftp://rpc.prize-signer.test", "https://rpc.prize-signer.test ", "not-a-url"]) {
        const res = await runSigner(
          db,
          journalPath,
          state,
          { PAYMENT_NETWORK: NETWORK, PAYMENT_DEPLOYMENTS: validPins, PAYMENT_RPC_URLS: JSON.stringify({ [NETWORK]: badUrl }), SPLIT_SIGNER_PRIVATE_KEY: SPLIT_SIGNER_KEY },
          [BASE_REVIEW],
        );
        expect(res._tag).toBe("Failure");
        if (res._tag === "Failure") expect(res.failure).toBeInstanceOf(ConfigInvalid);
      }

      const inheritedEnv = Object.assign(
        Object.create({ SPLIT_SIGNER_PRIVATE_KEY: SPLIT_SIGNER_KEY }),
        { PAYMENT_NETWORK: NETWORK, PAYMENT_DEPLOYMENTS: validPins, PAYMENT_RPC_URLS: JSON.stringify({ [NETWORK]: RPC_URL }) },
      ) as PrizeSignerEnv;
      const getterEnv = Object.defineProperty(
        { PAYMENT_DEPLOYMENTS: validPins, PAYMENT_RPC_URLS: JSON.stringify({ [NETWORK]: RPC_URL }), SPLIT_SIGNER_PRIVATE_KEY: SPLIT_SIGNER_KEY },
        "PAYMENT_NETWORK",
        { enumerable: true, get() { throw new Error("boom"); } },
      ) as PrizeSignerEnv;
      const revokedEnv = Proxy.revocable({}, {});
      revokedEnv.revoke();

      for (const badEnv of [null, [], inheritedEnv, getterEnv, revokedEnv.proxy] as ReadonlyArray<unknown>) {
        const res = await runSigner(db, journalPath, state, badEnv as PrizeSignerEnv, [BASE_REVIEW]);
        expect(res._tag).toBe("Failure");
        if (res._tag === "Failure") expect(res.failure).toBeInstanceOf(ConfigInvalid);
      }

      const revokedReview = Proxy.revocable({}, {});
      revokedReview.revoke();
      const getterReview = Object.defineProperty({ ...BASE_REVIEW }, "identityAuthority", {
        enumerable: true,
        get() { return REVIEWED_AUTHORITY; },
      });
      for (const badReviews of [null, [revokedReview.proxy], [getterReview]] as ReadonlyArray<unknown>) {
        const res = await runSigner(
          db,
          journalPath,
          state,
          { PAYMENT_NETWORK: NETWORK, PAYMENT_DEPLOYMENTS: validPins, PAYMENT_RPC_URLS: JSON.stringify({ [NETWORK]: RPC_URL }), SPLIT_SIGNER_PRIVATE_KEY: SPLIT_SIGNER_KEY },
          badReviews as ReadonlyArray<ReviewedPrizeFactory>,
        );
        expect(res._tag).toBe("Failure");
        if (res._tag === "Failure") expect(res.failure).toBeInstanceOf(ConfigInvalid);
      }

      const paddedPins = `${validPins}${" ".repeat(5_200)}`;
      const part1 = paddedPins.slice(0, 3_000);
      const part2 = paddedPins.slice(3_000);
      const frameHash = createHash("sha256").update(Buffer.from(paddedPins, "utf8")).digest("hex");
      const nullProtoEnv = Object.create(null) as Record<string, string>;
      nullProtoEnv.PAYMENT_NETWORK = NETWORK;
      nullProtoEnv.PAYMENT_RPC_URLS = JSON.stringify({ [NETWORK]: RPC_URL });
      nullProtoEnv.SPLIT_SIGNER_PRIVATE_KEY = SPLIT_SIGNER_KEY;
      nullProtoEnv.PAYMENT_DEPLOYMENTS = `pins:v1:2:${Buffer.byteLength(paddedPins, "utf8")}:${frameHash}`;
      nullProtoEnv.PAYMENT_DEPLOYMENTS_PART_1 = part1;
      nullProtoEnv.PAYMENT_DEPLOYMENTS_PART_2 = part2;

      const okRes = await runSigner(db, journalPath, state, nullProtoEnv, [BASE_REVIEW]);
      expect(okRes._tag).toBe("Success");
      if (okRes._tag === "Success") {
        expect(okRes.success).toEqual({ signed: 1, refused: 0, waiting: 0, failures: [] });
      }
      expect(await readRowState(db, "list-null-proto")).toEqual({ status: "signed", refusal: null, signer: SPLIT_SIGNER });
    });
  });
});
