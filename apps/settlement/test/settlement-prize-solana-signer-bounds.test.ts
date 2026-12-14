import { assert, describe, it } from "@effect/vitest";
import { ed25519 } from "@noble/curves/ed25519.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import type { ReviewedSolanaPrizeProgram } from "@repo/platform/chain/reviewed";
import { type Address, SYSTEM_PROGRAM, addressOf, base64Encode } from "@repo/platform/chain/solana";
import { ConfigInvalid } from "@repo/platform/config";
import { sha256Hex, webCrypto } from "@repo/platform/crypto";
import { d1, first, sql } from "@repo/platform/d1";
import { fileJournal } from "@repo/platform/journal";
import { database, migrate, startWorker } from "@repo/platform/testing";
import { frozenCopy } from "@repo/platform/testing/frozen";
import { migrationsDir } from "@repo/platform/testing/paths";
import { Effect, Layer, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import type { Bytes32 } from "../src/chain/evm/abi.ts";
import { accountDiscriminator } from "../src/chain/solana/accounts.ts";
import { keyBytes } from "../src/chain/solana/pda.ts";
import { prizeAddresses } from "../src/chain/solana/prize/addresses.ts";
import { NETWORKS } from "../src/kernels/networks.ts";
import { type PrizeSignerEnv } from "../src/signer/prizeSigner.vibe";
import { type SolanaSignerPrograms, signReadySolanaLists } from "../src/signer/prizeSignerSolana.vibe";

const NETWORK = "solana-mainnet";
const USDC = NETWORKS[NETWORK].assets[0].address as Address;
const GENESIS = NETWORKS[NETWORK].genesisHash;
const BPF_LOADER_2 = "BPFLoader2111111111111111111111111111111111";
const PROGRAM_BYTES = new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00]);
const NETWORK_DOMAIN = "11".repeat(32);
const WINDOW_START = 1_700_000_000n;
const WINDOW_END = 1_700_001_000n;
const BLOCK_TIME = 1_700_001_100;
const PAYOUT_DEADLINE = WINDOW_END + 15n * 86_400n;
const FREE_BALANCE = 5_000_000n;

function keyFromByte(fill: number): Address {
  const seed = new Uint8Array(32).fill(fill);
  const pub = ed25519.getPublicKey(seed);
  const resolved = addressOf(pub);
  if (resolved === undefined) throw new Error("failed to build test address");
  return resolved;
}

const PROGRAM_ID = keyFromByte(0x11);
const REGISTRAR = keyFromByte(0x22);
const IDENTITY_AUTHORITY = keyFromByte(0x33);
const FEE_RECIPIENT = keyFromByte(0x44);
const OWNER_A = keyFromByte(0x55);
const OWNER_B = keyFromByte(0x66);
const ALT_FEE_RECIPIENT = keyFromByte(0x77);
const SIGNER_SEED_BYTES = new Uint8Array(32).fill(0x88);
const SIGNER_SEED = bytesToHex(SIGNER_SEED_BYTES);
const SIGNER_ADDRESS = keyFromByte(0x88);
const PRIZE_ID_A = `0x${"a1".repeat(32)}` as Bytes32;
const PRIZE_ID_B = `0x${"b2".repeat(32)}` as Bytes32;
const SOURCE_A = `0x${"c1".repeat(32)}` as Bytes32;
const SOURCE_B = `0x${"c2".repeat(32)}` as Bytes32;

const ADDRESSES = prizeAddresses(PROGRAM_ID);
const CONFIG_ADDR = ADDRESSES.config();
const PRIZE_A = ADDRESSES.prize(OWNER_A, PRIZE_ID_A);
const PRIZE_B = ADDRESSES.prize(OWNER_B, PRIZE_ID_B);

const ListStateSchema = Schema.Struct({
  status: Schema.String,
  refusal: Schema.NullOr(Schema.String),
  signer: Schema.NullOr(Schema.String),
});

function writeI64(buf: Uint8Array, offset: number, value: bigint): void {
  new DataView(buf.buffer, buf.byteOffset, buf.byteLength).setBigInt64(offset, value, true);
}

function writeU64(buf: Uint8Array, offset: number, value: bigint): void {
  new DataView(buf.buffer, buf.byteOffset, buf.byteLength).setBigUint64(offset, value, true);
}

function encodeConfig(overrides: {
  readonly registrar?: Address;
  readonly identityAuthority?: Address;
  readonly splitSigner?: Address;
  readonly feeRecipient?: Address;
  readonly networkDomain?: string;
  readonly bindingDelay?: bigint;
  readonly frozen?: boolean;
} = {}): Uint8Array {
  const buf = new Uint8Array(298);
  buf.set(accountDiscriminator("Config"), 0);
  buf.set(keyBytes(overrides.registrar ?? REGISTRAR), 8);
  buf.set(keyBytes(overrides.identityAuthority ?? IDENTITY_AUTHORITY), 40);
  buf.set(keyBytes(overrides.splitSigner ?? SIGNER_ADDRESS), 72);
  buf.set(keyBytes(overrides.feeRecipient ?? FEE_RECIPIENT), 104);
  buf.set(hexToBytes(overrides.networkDomain ?? NETWORK_DOMAIN), 136);
  writeI64(buf, 168, overrides.bindingDelay ?? 259_200n);
  buf[176] = overrides.frozen ? 1 : 0;
  buf.set(keyBytes(SYSTEM_PROGRAM), 177);
  buf.set(keyBytes(SYSTEM_PROGRAM), 209);
  buf.set(keyBytes(SYSTEM_PROGRAM), 241);
  return buf;
}

function encodePrize(overrides: {
  readonly owner?: Address;
  readonly prizeId?: Bytes32;
  readonly mint?: Address;
  readonly free?: bigint;
} = {}): Uint8Array {
  const buf = new Uint8Array(256);
  buf.set(accountDiscriminator("Prize"), 0);
  buf.set(keyBytes(overrides.owner ?? OWNER_A), 8);
  buf.set(hexToBytes((overrides.prizeId ?? PRIZE_ID_A).slice(2)), 40);
  buf.set(keyBytes(overrides.mint ?? USDC), 72);
  buf[104] = 0;
  writeI64(buf, 105, WINDOW_START);
  writeI64(buf, 113, WINDOW_END);
  writeI64(buf, 121, PAYOUT_DEADLINE);
  writeU64(buf, 129, FREE_BALANCE);
  writeU64(buf, 137, overrides.free ?? FREE_BALANCE);
  return buf;
}

interface RpcAccountEntry {
  readonly data: Uint8Array;
  readonly owner: string;
  readonly executable?: boolean;
}

function rpcAccountValue(entry: RpcAccountEntry | undefined) {
  if (entry === undefined) return null;
  return {
    data: [base64Encode(entry.data), "base64"],
    executable: entry.executable ?? false,
    lamports: 1_000_000,
    owner: entry.owner,
    rentEpoch: 0,
  };
}

function makeMockRpc(options: {
  readonly accounts: Readonly<Record<string, RpcAccountEntry>>;
  readonly secondAccounts?: Readonly<Record<string, RpcAccountEntry>>;
  readonly blockTime?: number | null;
}) {
  let multiCalls = 0;
  return Layer.succeed(HttpClient.HttpClient, HttpClient.make((request) =>
    Effect.sync(() => {
      const raw = request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "";
      const parsed = JSON.parse(raw) as { readonly id: string | number; readonly method: string; readonly params: ReadonlyArray<unknown> };
      let result: unknown;
      if (parsed.method === "getGenesisHash") {
        result = GENESIS;
      } else if (parsed.method === "getAccountInfo") {
        const key = String(parsed.params[0]);
        result = { context: { slot: 100 }, value: rpcAccountValue(options.accounts[key]) };
      } else if (parsed.method === "getMultipleAccounts") {
        multiCalls += 1;
        const keys = parsed.params[0] as ReadonlyArray<string>;
        const sourceMap = multiCalls >= 2 && options.secondAccounts !== undefined ? options.secondAccounts : options.accounts;
        result = { context: { slot: 100 }, value: keys.map((key) => rpcAccountValue(sourceMap[key])) };
      } else if (parsed.method === "getBlockTime") {
        result = options.blockTime === undefined ? BLOCK_TIME : options.blockTime;
      } else {
        throw new Error(`unexpected RPC method: ${parsed.method}`);
      }
      return HttpClientResponse.fromWeb(
        request,
        new Response(JSON.stringify({ jsonrpc: "2.0", id: parsed.id, result }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    }),
  ));
}

function makePin(overrides: {
  readonly prize?: Address;
  readonly owner?: Address;
  readonly prizeId?: Bytes32;
  readonly programId?: Address;
} = {}) {
  return {
    chain: "solana",
    kind: "prize",
    network: NETWORK,
    programId: overrides.programId ?? PROGRAM_ID,
    prize: overrides.prize ?? PRIZE_A,
    owner: overrides.owner ?? OWNER_A,
    prizeId: overrides.prizeId ?? PRIZE_ID_A,
    mint: USDC,
    networkDomain: NETWORK_DOMAIN,
    genesisHash: GENESIS,
    splitSigner: SIGNER_ADDRESS,
  };
}

function makeEnv(pins: ReadonlyArray<Record<string, string>>, overrides: Partial<PrizeSignerEnv> = {}): PrizeSignerEnv {
  return {
    PAYMENT_NETWORK: NETWORK,
    PAYMENT_DEPLOYMENTS: JSON.stringify(pins),
    PAYMENT_RPC_URLS: JSON.stringify({ [NETWORK]: "https://rpc.example.invalid" }),
    SOLANA_SPLIT_SIGNER_SEED: SIGNER_SEED,
    ...overrides,
  };
}

async function withHarness<A>(fn: (ctx: {
  readonly db: Awaited<ReturnType<typeof database>>;
  readonly journalPath: string;
  readonly review: ReviewedSolanaPrizeProgram;
  readonly insertReady: (id: string, vault: Address, source: Bytes32) => Promise<void>;
  readonly readState: (id: string) => Promise<{ readonly status: string; readonly refusal: string | null; readonly signer: string | null }>;
}) => Promise<A>): Promise<A> {
  const mf = startWorker({ d1: { PAYMENTS_DB: "prize-solana-bounds" } });
  const copy = frozenCopy([]);
  try {
    const failed = (await migrate(mf, "PAYMENTS_DB", migrationsDir)).find((applied) => applied.error !== undefined);
    if (failed !== undefined) throw new Error(`migration ${failed.file} failed`);
    const db = await database(mf, "PAYMENTS_DB");
    const codeSha256 = await Effect.runPromise(sha256Hex(PROGRAM_BYTES).pipe(Effect.provide(webCrypto)));
    const review: ReviewedSolanaPrizeProgram = {
      network: NETWORK,
      sourceCommit: "0".repeat(40),
      programId: PROGRAM_ID,
      codeSha256,
      registrar: REGISTRAR,
      identityAuthority: IDENTITY_AUTHORITY,
      splitSigner: SIGNER_ADDRESS,
      feeRecipient: FEE_RECIPIENT,
      networkDomain: NETWORK_DOMAIN,
      bindingDelaySeconds: 259_200n,
    };
    const insertReady = async (id: string, vault: Address, source: Bytes32) => {
      const entries = JSON.stringify([{ actorId: "501", gross: "1000000", sourceDigest: source }]);
      await db.prepare(
        "INSERT INTO prize_award_lists (id, network, vault, kind, sequence, entries, excluded_actor_ids, total, count, status, created_at) VALUES (?, ?, ?, 'split', 1, ?, '[]', '1000000', 1, 'ready', '2026-12-11T00:00:00.000Z')",
      ).bind(id, NETWORK, vault, entries).run();
    };
    const readState = async (id: string) => {
      const row = await Effect.runPromise(
        first(ListStateSchema, sql`SELECT status, refusal, signer FROM prize_award_lists WHERE id = ${id}`).pipe(Effect.provide(d1(db))),
      );
      if (row === undefined) throw new Error(`missing row ${id}`);
      return row;
    };
    return await fn({ db, journalPath: `${copy.root}/journal.sqlite`, review, insertReady, readState });
  } finally {
    copy.dispose();
    await mf.dispose();
  }
}

describe(`Solana prize signer fail-closed boundaries (spec/settlement/prizeSigner.md, "Only the live split signer signs, and never with the identity authority's key"; spec/settlement/prizeSigner.md, "Story: Sign a ready prize award list once")`, () => {
  it("re-verifies Config and Prize invariants on the second finalized read and refuses tampered state while keeping valid lists signing", async () => {
    await withHarness(async ({ db, journalPath, review, insertReady, readState }) => {
      const baseAccounts: Record<string, RpcAccountEntry> = {
        [PROGRAM_ID]: { data: PROGRAM_BYTES, owner: BPF_LOADER_2, executable: true },
        [CONFIG_ADDR]: { data: encodeConfig(), owner: PROGRAM_ID },
        [PRIZE_A]: { data: encodePrize(), owner: PROGRAM_ID },
      };

      await insertReady("row-tampered", PRIZE_A, SOURCE_A);
      const tamperedRpc = makeMockRpc({
        accounts: baseAccounts,
        secondAccounts: {
          ...baseAccounts,
          [CONFIG_ADDR]: { data: encodeConfig({ feeRecipient: ALT_FEE_RECIPIENT }), owner: PROGRAM_ID },
          [PRIZE_A]: { data: encodePrize({ owner: OWNER_B, free: FREE_BALANCE * 10n }), owner: PROGRAM_ID },
        },
      });
      const tamperedReport = await Effect.runPromise(
        signReadySolanaLists(makeEnv([makePin()]), { programs: [review], genesis: GENESIS }).pipe(
          Effect.provide(Layer.mergeAll(d1(db), fileJournal(journalPath), webCrypto, tamperedRpc)),
        ),
      );
      assert.strictEqual(tamperedReport.signed, 0);
      assert.strictEqual(tamperedReport.waiting, 1);
      assert.deepStrictEqual(tamperedReport.failures, [`${PRIZE_A}: prize_state_unreadable`]);
      assert.strictEqual((await readState("row-tampered")).status, "ready");

      const validRpc = makeMockRpc({ accounts: baseAccounts });
      const validReport = await Effect.runPromise(
        signReadySolanaLists(makeEnv([makePin()]), { programs: [review], genesis: GENESIS }).pipe(
          Effect.provide(Layer.mergeAll(d1(db), fileJournal(journalPath), webCrypto, validRpc)),
        ),
      );
      assert.strictEqual(validReport.signed, 1);
      assert.deepStrictEqual(validReport.failures, []);
      assert.strictEqual((await readState("row-tampered")).status, "signed");
    });
  });

  it("refuses ambiguous duplicate prize pins without holding up other vaults and refuses duplicate reviewed program entries", async () => {
    await withHarness(async ({ db, journalPath, review, insertReady, readState }) => {
      const baseAccounts: Record<string, RpcAccountEntry> = {
        [PROGRAM_ID]: { data: PROGRAM_BYTES, owner: BPF_LOADER_2, executable: true },
        [CONFIG_ADDR]: { data: encodeConfig(), owner: PROGRAM_ID },
        [PRIZE_A]: { data: encodePrize({ owner: OWNER_A, prizeId: PRIZE_ID_A }), owner: PROGRAM_ID },
        [PRIZE_B]: { data: encodePrize({ owner: OWNER_B, prizeId: PRIZE_ID_B }), owner: PROGRAM_ID },
      };

      await insertReady("row-ambiguous-a", PRIZE_A, SOURCE_A);
      await insertReady("row-clean-b", PRIZE_B, SOURCE_B);
      const duplicatePins = [
        makePin({ prize: PRIZE_A, owner: OWNER_A, prizeId: PRIZE_ID_A }),
        makePin({ prize: PRIZE_A, owner: OWNER_B, prizeId: PRIZE_ID_A }),
        makePin({ prize: PRIZE_B, owner: OWNER_B, prizeId: PRIZE_ID_B }),
      ];
      const dupReport = await Effect.runPromise(
        signReadySolanaLists(makeEnv(duplicatePins), { programs: [review], genesis: GENESIS }).pipe(
          Effect.provide(Layer.mergeAll(d1(db), fileJournal(journalPath), webCrypto, makeMockRpc({ accounts: baseAccounts }))),
        ),
      );
      assert.strictEqual(dupReport.signed, 1);
      assert.strictEqual(dupReport.waiting, 1);
      assert.deepStrictEqual(dupReport.failures, [`${PRIZE_A}: ambiguous_prize_pin`]);
      assert.strictEqual((await readState("row-ambiguous-a")).status, "ready");
      assert.strictEqual((await readState("row-clean-b")).status, "signed");

      const conflictingReview: ReviewedSolanaPrizeProgram = { ...review, identityAuthority: SIGNER_ADDRESS };
      const ambigReviewReport = await Effect.runPromise(
        signReadySolanaLists(makeEnv([makePin({ prize: PRIZE_A })]), { programs: [review, conflictingReview], genesis: GENESIS }).pipe(
          Effect.provide(Layer.mergeAll(d1(db), fileJournal(journalPath), webCrypto, makeMockRpc({ accounts: baseAccounts }))),
        ),
      );
      assert.strictEqual(ambigReviewReport.signed, 0);
      assert.strictEqual(ambigReviewReport.waiting, 1);
      assert.deepStrictEqual(ambigReviewReport.failures, [`${PRIZE_A}: ambiguous_reviewed_program`]);
      assert.strictEqual((await readState("row-ambiguous-a")).status, "ready");
    });
  });

  it("rejects wrong PAYMENT_NETWORK, invalid RPC URLs, and hostile env/program carriers with typed ConfigInvalid while allowing null-prototype carriers", async () => {
    await withHarness(async ({ db, journalPath, review, insertReady }) => {
      const baseAccounts: Record<string, RpcAccountEntry> = {
        [PROGRAM_ID]: { data: PROGRAM_BYTES, owner: BPF_LOADER_2, executable: true },
        [CONFIG_ADDR]: { data: encodeConfig(), owner: PROGRAM_ID },
        [PRIZE_A]: { data: encodePrize(), owner: PROGRAM_ID },
      };
      await insertReady("row-config-check", PRIZE_A, SOURCE_A);

      const runResult = (env: unknown, solana: unknown) =>
        Effect.runPromise(
          Effect.result(
            signReadySolanaLists(env as PrizeSignerEnv, solana as SolanaSignerPrograms).pipe(
              Effect.provide(Layer.mergeAll(d1(db), fileJournal(journalPath), webCrypto, makeMockRpc({ accounts: baseAccounts }))),
            ),
          ),
        );

      const validSolana: SolanaSignerPrograms = { programs: [review], genesis: GENESIS };
      const wrongNet = await runResult(makeEnv([makePin()], { PAYMENT_NETWORK: "base-mainnet" }), validSolana);
      assert.strictEqual(wrongNet._tag, "Failure");
      assert.isTrue(wrongNet._tag === "Failure" && wrongNet.failure instanceof ConfigInvalid);

      for (const badUrl of ["   ", "ftp://rpc.example.invalid", "javascript:alert(1)", " https://rpc.example.invalid"]) {
        const res = await runResult(makeEnv([makePin()], { PAYMENT_RPC_URLS: JSON.stringify({ [NETWORK]: badUrl }) }), validSolana);
        assert.strictEqual(res._tag, "Failure");
        assert.isTrue(res._tag === "Failure" && res.failure instanceof ConfigInvalid);
      }

      const inheritedEnv = Object.create(makeEnv([makePin()])) as PrizeSignerEnv;
      const getterEnv = {} as Record<string, unknown>;
      Object.defineProperty(getterEnv, "SOLANA_SPLIT_SIGNER_SEED", {
        enumerable: true,
        get() {
          throw new Error("getter boom");
        },
      });
      const revoked = Proxy.revocable(makeEnv([makePin()]), {});
      revoked.revoke();

      for (const badEnv of [
        null,
        [],
        inheritedEnv,
        getterEnv,
        revoked.proxy,
        { ...makeEnv([makePin()]), SOLANA_SPLIT_SIGNER_SEED: 12345 },
      ]) {
        const res = await runResult(badEnv, validSolana);
        assert.strictEqual(res._tag, "Failure");
        assert.isTrue(res._tag === "Failure" && res.failure instanceof ConfigInvalid);
      }

      const badSolanaRevoked = Proxy.revocable(validSolana, {});
      badSolanaRevoked.revoke();
      for (const badSolana of [
        null,
        { programs: "not-array", genesis: GENESIS },
        { programs: [review], genesis: "   " },
        Object.create(validSolana),
        badSolanaRevoked.proxy,
      ]) {
        const res = await runResult(makeEnv([makePin()]), badSolana);
        assert.strictEqual(res._tag, "Failure");
        assert.isTrue(res._tag === "Failure" && res.failure instanceof ConfigInvalid);
      }

      const nullProtoEnv = Object.assign(Object.create(null) as Record<string, unknown>, makeEnv([makePin()]));
      const nullProtoSolana = Object.assign(Object.create(null) as Record<string, unknown>, validSolana);
      const ok = await runResult(nullProtoEnv, nullProtoSolana);
      assert.strictEqual(ok._tag, "Success");
      if (ok._tag === "Success") {
        assert.strictEqual(ok.success.signed, 1);
        assert.deepStrictEqual(ok.success.failures, []);
      }
    });
  });
});
