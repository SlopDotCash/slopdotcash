import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { hexToBytes } from "@noble/hashes/utils.js";
import { keccak256 } from "viem";
import type { Hex } from "@repo/platform/chain/evm";
import { sha256Hex, webCrypto } from "@repo/platform/crypto";
import { D1, d1, sql } from "@repo/platform/d1";
import { outboundVia } from "@repo/platform/http";
import { fileJournal } from "@repo/platform/journal";
import { database, migrate, startWorker } from "@repo/platform/testing";
import { settableClock } from "@repo/platform/testing/clock";
import { frozenCopy } from "@repo/platform/testing/frozen";
import { migrationsDir } from "@repo/platform/testing/paths";
import {
  type ChainView,
  apply,
  emptyView,
  factsAt,
  initial,
  monthSample,
  windowClosesAt,
  windowOpensAt,
} from "../gen/settlement__monthlyCommitment.effect.vibe";
import {
  type Bytes32,
  type EvmAddress,
  addressWord,
  awardCall,
  escrowGetter,
  evmAddress,
  factoryGetter,
  uintWord,
} from "../src/chain/evm/abi.ts";
import {
  MONTHLY_RESERVE_VERSION,
  MONTHLY_RESERVE_VERSION_CALL,
  SOURCE_SEQUENCE_CALL,
  monthlyReserveCall,
  monthlyRootCall,
} from "../src/chain/evm/monthlyRoot.ts";
import { ordinaryFeeBase } from "../src/kernels/fees.ts";
import { createJournal, journaled, ordinaryScope, within } from "../src/journal/journal.vibe";
import { MonthlyFacts, awardSource, executionSnapshot } from "../src/monthly/store.vibe";
import { signedIn } from "../src/sender.auth.vibe";
import { AttesterConfig, attesterConfig, reviewedDeployment } from "../src/signer/evm.vibe";
import {
  type MonthlyIntentRecord,
  MonthlyRefused,
  attestEvmMonth,
  decide,
  journalIntent,
  monthKey,
  retainSignature,
  signEscrowDigest,
} from "../src/signer/monthlyRoot.vibe";

const network = "base-mainnet";
const projectId = "monthly-root-bounds";
const period = "2026-11";
const periodNumber = 202611;
const opensAt = windowOpensAt(periodNumber);
const closesAt = windowClosesAt(periodNumber);

const SIGNER_KEY_HEX: Hex = `0x${"11".repeat(32)}`;
const OTHER_KEY_HEX: Hex = `0x${"22".repeat(32)}`;

function addressFromKey(keyHex: Hex): EvmAddress {
  const pub = secp256k1.getPublicKey(hexToBytes(keyHex.slice(2)), false);
  const hash = keccak256(pub.slice(1));
  const parsed = evmAddress(`0x${hash.slice(-40)}`);
  if (parsed === undefined) throw new Error("invalid derived address");
  return parsed;
}

const SIGNER_ADDR = addressFromKey(SIGNER_KEY_HEX);
const OTHER_ADDR = addressFromKey(OTHER_KEY_HEX);
const VAULT_LOWER = "0x000000000000000000000000000000000000a1b2" as EvmAddress;
const VAULT_MIXED = "0x000000000000000000000000000000000000A1B2";
const FACTORY_ADDR = "0x000000000000000000000000000000000000f001" as EvmAddress;
const ASSET_ADDR = "0x000000000000000000000000000000000000c001" as EvmAddress;
const OWNER_ADDR = "0x000000000000000000000000000000000000d001" as EvmAddress;
const FEE_ADDR = "0x000000000000000000000000000000000000e001" as EvmAddress;
const REGISTRAR_ADDR = "0x000000000000000000000000000000000000b001" as EvmAddress;
const PROJECT_WORD = `0x${"55".repeat(32)}` as Bytes32;
const RUNTIME_CODE = "0x6001600055" as Hex;
const ZERO_WORD: Hex = `0x${"00".repeat(32)}`;
const EMPTY_AWARD_WORDS: Hex = `0x${"00".repeat(32 * 6)}`;

interface RpcPhaseState {
  height: number;
  timestamp: number;
  authority: EvmAddress;
  cap: bigint;
  admittedRoot: Bytes32;
  admittedTotal: bigint;
  admittedRemaining: bigint;
  sourceSequence: bigint;
}

function makeMockRpcFetch(options: {
  readonly vault: EvmAddress;
  readonly factory: EvmAddress;
  readonly projectWord: Bytes32;
  readonly phases: ReadonlyArray<RpcPhaseState>;
  readonly onHead?: (callIndex: number) => void;
}) {
  let headCalls = 0;
  const currentPhase = (): RpcPhaseState => {
    const idx = Math.min(Math.max(headCalls - 1, 0), options.phases.length - 1);
    const phase = options.phases[idx];
    if (phase === undefined) throw new Error("missing rpc phase");
    return phase;
  };
  const rootCallData = monthlyRootCall(periodNumber).toLowerCase();
  const reserveCallData = monthlyReserveCall(periodNumber).toLowerCase();
  const versionCallData = MONTHLY_RESERVE_VERSION_CALL.toLowerCase();
  const seqCallData = SOURCE_SEQUENCE_CALL.toLowerCase();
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
  const escrowMonthlyEnabled = escrowGetter("monthlyEnabled").toLowerCase();
  const escrowMonthlyCap = escrowGetter("monthlyCap").toLowerCase();
  const awardSelector = awardCall(`0x${"11".repeat(32)}` as Bytes32).slice(0, 10).toLowerCase();

  return async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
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
    const parsed = JSON.parse(raw) as { readonly id?: number; readonly method: string; readonly params?: ReadonlyArray<unknown> };
    const reply = (result: unknown) =>
      new Response(JSON.stringify({ jsonrpc: "2.0", id: parsed.id ?? 1, result }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });

    if (parsed.method === "eth_chainId") return reply("0x2105");
    if (parsed.method === "eth_getCode") return reply(RUNTIME_CODE);
    if (parsed.method === "eth_getStorageAt") return reply(ZERO_WORD);
    if (parsed.method === "eth_getBlockByNumber") {
      headCalls += 1;
      options.onHead?.(headCalls);
      const st = currentPhase();
      return reply({
        number: `0x${st.height.toString(16)}`,
        timestamp: `0x${st.timestamp.toString(16)}`,
        hash: `0x${"aa".repeat(32)}`,
        parentHash: `0x${"bb".repeat(32)}`,
        transactions: [],
      });
    }
    if (parsed.method === "eth_call") {
      const call = parsed.params?.[0] as { readonly to: string; readonly data: string };
      const to = call.to.toLowerCase();
      const data = call.data.toLowerCase();
      const st = currentPhase();
      if (to === options.factory.toLowerCase()) {
        if (data === factoryRegistrar) return reply(addressWord(REGISTRAR_ADDR));
        if (data === factoryFee) return reply(addressWord(FEE_ADDR));
        if (data === factoryBindingDelay) return reply(uintWord(0n));
        if (data === factoryRotationDelay) return reply(uintWord(604800n));
        return reply(addressWord(options.vault));
      }
      if (to === options.vault.toLowerCase()) {
        if (data === escrowToken) return reply(addressWord(ASSET_ADDR));
        if (data === escrowOwner) return reply(addressWord(OWNER_ADDR));
        if (data === escrowFee) return reply(addressWord(FEE_ADDR));
        if (data === escrowFactory) return reply(addressWord(options.factory));
        if (data === escrowBindingDelay) return reply(uintWord(0n));
        if (data === escrowPurpose) return reply(uintWord(0n));
        if (data === escrowProjectId) return reply(options.projectWord);
        if (data === versionCallData) return reply(uintWord(MONTHLY_RESERVE_VERSION));
        if (data === rootCallData) return reply(st.admittedRoot);
        if (data === reserveCallData) {
          const words = [
            PROJECT_WORD.slice(2),
            uintWord(st.admittedTotal).slice(2),
            uintWord(st.admittedRemaining).slice(2),
            uintWord(1n).slice(2),
            uintWord(BigInt(opensAt + 10)).slice(2),
          ].join("");
          return reply(`0x${words}`);
        }
        if (data === seqCallData) return reply(uintWord(st.sourceSequence));
        if (data === escrowAuthority) return reply(addressWord(st.authority));
        if (data === escrowMonthlyEnabled) return reply(uintWord(1n));
        if (data === escrowMonthlyCap) return reply(uintWord(st.cap));
        if (data.startsWith(awardSelector)) return reply(EMPTY_AWARD_WORDS);
      }
      return reply(ZERO_WORD);
    }
    return reply(ZERO_WORD);
  };
}

function viewAt(height: number, sourceSequence: number, change: Partial<ChainView> = {}): ChainView {
  return { ...emptyView, height, time: opensAt + height * 100, sourceSequence, cap: [8], ...change };
}

function setupMonthEnv(options: {
  readonly manifestVault: string;
  readonly pinKind?: "prize";
  readonly phases: ReadonlyArray<RpcPhaseState>;
  readonly restrictedRef?: { value: boolean };
  readonly onHead?: (callIndex: number) => void;
}) {
  return Effect.gen(function* () {
    const codeSha256 = yield* sha256Hex(hexToBytes(RUNTIME_CODE.slice(2)));
    const mf = startWorker({ d1: { PAYMENTS_DB: `monthly-root-bounds-${Math.random().toString(36).slice(2)}` } });
    const applied = yield* Effect.promise(() => migrate(mf, "PAYMENTS_DB", migrationsDir));
    const failed = applied.find((item) => item.error !== undefined);
    if (failed !== undefined) throw new Error(`migration failed: ${failed.file}`);
    const db = yield* Effect.promise(() => database(mf, "PAYMENTS_DB"));
    const scratch = frozenCopy([]);
    const journalPath = `${scratch.root}/monthly-root-bounds.sqlite`;

    const manifest = JSON.stringify({
      id: projectId,
      status: "active",
      name: projectId,
      authority: { state: "verified" },
      terms: { receiptPolicy: { state: "active" } },
      reward: { kind: "monthly-pool", monthlyCapMinor: "50000000", rewardStartAt: "2026-10-01T00:00:00.000Z" },
      escrow: {
        chain: "base",
        effectiveCycle: period,
        feeMode: "deduct-from-gross",
        feeBasisPoints: 200,
        withdrawalFeeBasisPoints: 200,
        deployments: [
          {
            network,
            vault: options.manifestVault,
            asset: ASSET_ADDR,
            owner: OWNER_ADDR,
            identityAuthority: SIGNER_ADDR,
            feeRecipient: FEE_ADDR,
          },
        ],
      },
    });
    const manifestSha256 = yield* sha256Hex(manifest);
    const sourceSnapshotSha256 = yield* sha256Hex(`ledger:${projectId}`);
    const source1 = yield* awardSource(projectId, periodNumber, 101);
    const frozenAt = "2026-12-04T00:00:00.000Z";
    const snapshot = JSON.stringify(
      yield* executionSnapshot({
        base: { projectId, period, manifestSha256, sourceSnapshotSha256, capBase: "50000000" },
        rows: [{ githubUserId: "101", login: "ada", grossBase: 5_000_000n, sourceDigest: source1 }],
        allocationSequence: 0,
        trigger: "automatic",
        manifestSha256,
        network,
        vault: options.manifestVault,
        asset: ASSET_ADDR,
        frozenAt,
      }),
    );
    const snapshotSha256 = yield* sha256Hex(snapshot);

    yield* Effect.provide(
      Effect.gen(function* () {
        const dbSvc = yield* D1;
        yield* dbSvc.batch([
          sql`INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, created_at) VALUES (${projectId}, 1, ${manifest}, ${manifestSha256}, 'Activated', '2026-10-01T00:00:00.000Z')`,
          sql`INSERT INTO monthly_reward_bases (project_id, period, manifest, manifest_sha256, source_snapshot_sha256, cap_base, recipient_count, created_at) VALUES (${projectId}, ${period}, ${manifest}, ${manifestSha256}, ${sourceSnapshotSha256}, '50000000', 1, '2026-12-01T12:00:00.000Z')`,
          sql`INSERT INTO monthly_reward_base_rows (project_id, period, github_user_id, github_login, gross_base, source_digest) VALUES (${projectId}, ${period}, '101', 'ada', '5000000', ${source1})`,
          sql`INSERT INTO monthly_payment_runs (project_id, period, trigger, actor_id, allocation_sequence, snapshot, snapshot_sha256, network, vault, total_gross_base, frozen_at, obligations_created_at) VALUES (${projectId}, ${period}, 'automatic', NULL, 0, ${snapshot}, ${snapshotSha256}, ${network}, ${options.manifestVault}, '5000000', ${frozenAt}, '2026-12-04T00:05:00.000Z')`,
          sql`INSERT INTO monthly_payment_obligations (project_id, period, github_user_id, github_login, gross_base, fee_base, source_digest, network, vault, created_at) VALUES (${projectId}, ${period}, '101', 'ada', '5000000', ${ordinaryFeeBase(5_000_000n).toString()}, ${source1}, ${network}, ${options.manifestVault}, '2026-12-04T00:05:00.000Z')`,
          sql`INSERT INTO monthly_payment_settings (project_id, sequence, automatic, actor_id, created_at) VALUES (${projectId}, 1, 1, '4242', '2026-11-20T00:00:00.000Z')`,
        ]);
      }),
      d1(db),
    );

    const pin = {
      network,
      chain: "base",
      chainId: "8453",
      projectId,
      vault: VAULT_LOWER,
      asset: ASSET_ADDR,
      owner: OWNER_ADDR,
      identityAuthority: SIGNER_ADDR,
      feeRecipient: FEE_ADDR,
      deploymentTransaction: `0x${"33".repeat(32)}`,
      sourceCommit: "7fdedd3507c3f79217ccc896ace0e0b7472ca092",
      codeSha256,
      factory: FACTORY_ADDR,
      factoryCodeSha256: codeSha256,
      registrar: REGISTRAR_ADDR,
      gasCeiling: "500000",
      bindingDelaySeconds: "0",
      ...(options.pinKind === "prize" ? { kind: "prize", prizeId: `0x${"99".repeat(32)}` } : {}),
    };

    const baseConfig = yield* attesterConfig(
      {
        SIGNER_STACK: "production",
        PAYMENT_RPC_URLS: JSON.stringify({ [network]: "https://rpc.mock.local" }),
        SIGNER_PRIVATE_KEY: SIGNER_KEY_HEX,
      },
      JSON.stringify([pin]),
    );
    const config = options.pinKind === "prize" ? { ...baseConfig, pins: [pin as typeof baseConfig.pins[number]] } : baseConfig;

    const now = opensAt + 3600;
    const clock = settableClock(now * 1000);
    const facts = Layer.succeed(MonthlyFacts, {
      of: () =>
        Effect.succeed({
          eligibility: {
            revision: 1,
            active: true,
            paused: false,
            restricted: options.restrictedRef?.value ?? false,
            retired: false,
            vaultRegistered: true,
            networkServed: true,
            monthlyPoolReward: true,
          },
          current: { number: 1, manifest, manifestSha256 },
          served: new Set([network]),
        }),
    });

    const mockFetch = makeMockRpcFetch({
      vault: VAULT_LOWER,
      factory: FACTORY_ADDR,
      projectWord: PROJECT_WORD,
      phases: options.phases,
      onHead: options.onHead,
    });

    const envLayer = Layer.mergeAll(
      d1(db),
      fileJournal(journalPath),
      webCrypto,
      outboundVia({ fetch: mockFetch }),
      clock.layer,
      facts,
      KeyValueStore.layerMemory,
      Layer.succeed(AttesterConfig, config),
    );

    yield* Effect.provide(createJournal(), envLayer);

    return {
      envLayer,
      snapshotSha256,
      now,
      request: { projectId, period, network, snapshotSha256 },
      cleanup: () =>
        Effect.gen(function* () {
          yield* Effect.promise(() => mf.dispose());
          scratch.dispose();
        }),
    };
  });
}

describe('monthlyRoot bounds (spec/settlement/monthlyCommitment.md, "The journal reads the chain only at a newer finalized height"; spec/settlement/monthlyCommitment.md, "The attester re-reads the signing facts at the same finalized height and refuses without signing"; spec/settlement/monthlyCommitment.md, "The first authorization, signed attempts and freeze time are immutable"; spec/settlement/monthlyCommitment.md, "Every attempt is within the frozen allocation and the cap"; spec/settlement/signer.md, "Each service key permits only its named operations, and only the approved exceptions move funds")', () => {
  it.effect("decide refuses height-0 views and same-height equivocating views while keeping identical same-height views idempotent", () =>
    Effect.gen(function* () {
      const authorized = yield* apply(initial, { type: "authorize", family: "EvmV2", month: monthSample }, signedIn("attester"));
      const heightZero = yield* Effect.result(decide(authorized, viewAt(0, 0), factsAt(0), "attester"));
      assert.strictEqual(heightZero._tag, "Failure");
      if (heightZero._tag === "Failure") assert.instanceOf(heightZero.failure, MonthlyRefused);

      const observed = yield* apply(authorized, { type: "observe", view: viewAt(10, 1) }, signedIn("attester"));
      const identical = yield* decide(observed, viewAt(10, 1), factsAt(10), "attester");
      assert.deepStrictEqual({ events: identical.events, sign: identical.sign }, { events: [], sign: false });

      const equivocated = yield* Effect.result(
        decide(observed, viewAt(10, 1, { authority: "attacker", admittedRoot: "r-evil" }), factsAt(10), "attester"),
      );
      assert.strictEqual(equivocated._tag, "Failure");
      if (equivocated._tag === "Failure") assert.instanceOf(equivocated.failure, MonthlyRefused);
    }),
  );

  it.effect("journalIntent and retainSignature reject allocation mismatch, frozenAt drift, and mismatched stored authorizations", () =>
    Effect.gen(function* () {
      const scratch = frozenCopy([]);
      const layer = Layer.mergeAll(fileJournal(`${scratch.root}/journal.sqlite`), webCrypto);
      try {
        yield* Effect.provide(
          Effect.gen(function* () {
            yield* createJournal();
            const month = monthKey(network, VAULT_LOWER, period);
            const intentKey = `${month}:v2:0`;
            const intentA: MonthlyIntentRecord = {
              snapshotSha256: "a".repeat(64),
              messageHex: "11".repeat(32),
              authority: SIGNER_ADDR,
              frozenAt: "1796342500",
            };
            const intentB: MonthlyIntentRecord = {
              snapshotSha256: "b".repeat(64),
              messageHex: "22".repeat(32),
              authority: OTHER_ADDR,
              frozenAt: "1796342600",
            };

            const mismatchAlloc = yield* Effect.result(
              within(ordinaryScope, (entries) =>
                journalIntent(entries, intentKey, intentA, { month, snapshotSha256: "c".repeat(64) }),
              ),
            );
            assert.strictEqual(mismatchAlloc._tag, "Failure");

            yield* within(ordinaryScope, (entries) =>
              journalIntent(entries, intentKey, intentA, { month, snapshotSha256: intentA.snapshotSha256 }),
            );

            const frozenDrift = yield* Effect.result(
              within(ordinaryScope, (entries) =>
                journalIntent(entries, intentKey, { ...intentA, frozenAt: "1796342999" }, undefined),
              ),
            );
            assert.strictEqual(frozenDrift._tag, "Failure");

            const signedA = {
              plan: {
                request: { projectId, period, network, snapshotSha256: intentA.snapshotSha256 },
                deployment: {},
                family: "evm" as const,
                allocationRoot: `0x${"aa".repeat(32)}`,
                messageHex: intentA.messageHex,
                totalGrossBase: "5000000",
                frozenAt: intentA.frozenAt,
                entries: [],
              },
              signatureHex: "33".repeat(65),
            };
            yield* retainSignature(intentKey, intentA, signedA);

            const stolenReplay = yield* Effect.result(
              retainSignature(intentKey, intentB, {
                plan: {
                  request: { projectId, period, network, snapshotSha256: intentB.snapshotSha256 },
                  deployment: {},
                  family: "evm" as const,
                  allocationRoot: `0x${"bb".repeat(32)}`,
                  messageHex: intentB.messageHex,
                  totalGrossBase: "5000000",
                  frozenAt: intentB.frozenAt,
                  entries: [],
                },
                signatureHex: "44".repeat(65),
              }),
            );
            assert.strictEqual(stolenReplay._tag, "Failure");
            if (stolenReplay._tag === "Failure") assert.instanceOf(stolenReplay.failure, MonthlyRefused);
          }),
          layer,
        );
      } finally {
        scratch.dispose();
      }
    }),
  );

  it.effect("attestEvmMonth canonicalizes EVM vault casing in journal keys, rejects tampered retained signatures, and rejects prize vaults or bad chain timestamps", () =>
    Effect.gen(function* () {
      const validPhase: RpcPhaseState = {
        height: 10,
        timestamp: opensAt + 100,
        authority: SIGNER_ADDR,
        cap: 50_000_000n,
        admittedRoot: ZERO_WORD as Bytes32,
        admittedTotal: 0n,
        admittedRemaining: 0n,
        sourceSequence: 0n,
      };
      const env = yield* setupMonthEnv({ manifestVault: VAULT_MIXED, phases: [validPhase] });
      try {
        yield* Effect.provide(
          Effect.gen(function* () {
            const lowerAllocationKey = `${monthKey(network, VAULT_LOWER, period)}:allocation`;
            yield* journaled((entries) => entries.put(lowerAllocationKey, { snapshotSha256: "f".repeat(64) }));
            const bypass = yield* Effect.result(attestEvmMonth(env.request, env.now));
            assert.strictEqual(bypass._tag, "Failure");
            if (bypass._tag === "Failure") {
              assert.instanceOf(bypass.failure, MonthlyRefused);
              assert.strictEqual(bypass.failure.reason, "Monthly authorization already bound to another allocation");
            }
          }),
          env.envLayer,
        );
      } finally {
        yield* env.cleanup();
      }

      const envTampered = yield* setupMonthEnv({ manifestVault: VAULT_LOWER, phases: [validPhase] });
      try {
        yield* Effect.provide(
          Effect.gen(function* () {
            const firstRun = yield* attestEvmMonth(envTampered.request, envTampered.now);
            assert.isDefined(firstRun.run.signed);
            const intentKey = `${monthKey(network, VAULT_LOWER, period)}:v2:0`;
            yield* journaled((entries) =>
              Effect.gen(function* () {
                const stored = (yield* entries.get(intentKey)) as MonthlyIntentRecord;
                yield* entries.put(intentKey, {
                  ...stored,
                  authorization: {
                    ...stored.authorization!,
                    signatureHex: "00".repeat(65),
                  },
                });
              }),
            );
            const replayed = yield* Effect.result(attestEvmMonth(envTampered.request, envTampered.now));
            assert.strictEqual(replayed._tag, "Failure");
            if (replayed._tag === "Failure") {
              assert.instanceOf(replayed.failure, MonthlyRefused);
              assert.strictEqual(replayed.failure.reason, "Monthly journal authorization does not match expected attempt");
            }
          }),
          envTampered.envLayer,
        );
      } finally {
        yield* envTampered.cleanup();
      }

      const envZeroTime = yield* setupMonthEnv({
        manifestVault: VAULT_LOWER,
        phases: [{ ...validPhase, timestamp: 0 }],
      });
      try {
        yield* Effect.provide(
          Effect.gen(function* () {
            const zeroTs = yield* Effect.result(attestEvmMonth(envZeroTime.request, envZeroTime.now));
            assert.strictEqual(zeroTs._tag, "Failure");
            if (zeroTs._tag === "Failure") {
              assert.instanceOf(zeroTs.failure, MonthlyRefused);
              assert.strictEqual(zeroTs.failure.reason, "Invalid finalized block time");
            }
          }),
          envZeroTime.envLayer,
        );
      } finally {
        yield* envZeroTime.cleanup();
      }

      const envBadReserve = yield* setupMonthEnv({
        manifestVault: VAULT_LOWER,
        phases: [
          {
            ...validPhase,
            admittedRoot: `0x${"cd".repeat(32)}` as Bytes32,
            admittedTotal: 1_000_000n,
            admittedRemaining: 5_000_000n,
          },
        ],
      });
      try {
        yield* Effect.provide(
          Effect.gen(function* () {
            const badReserve = yield* Effect.result(attestEvmMonth(envBadReserve.request, envBadReserve.now));
            assert.strictEqual(badReserve._tag, "Failure");
            if (badReserve._tag === "Failure") {
              assert.instanceOf(badReserve.failure, MonthlyRefused);
              assert.strictEqual(badReserve.failure.reason, "Malformed monthly chain state");
            }
          }),
          envBadReserve.envLayer,
        );
      } finally {
        yield* envBadReserve.cleanup();
      }

      const envPrize = yield* setupMonthEnv({
        manifestVault: VAULT_LOWER,
        pinKind: "prize",
        phases: [validPhase],
      });
      try {
        yield* Effect.provide(
          Effect.gen(function* () {
            const prizeAttempt = yield* Effect.result(attestEvmMonth(envPrize.request, envPrize.now));
            assert.strictEqual(prizeAttempt._tag, "Failure");
            if (prizeAttempt._tag === "Failure") {
              assert.instanceOf(prizeAttempt.failure, MonthlyRefused);
              assert.strictEqual(prizeAttempt.failure.reason, "Monthly deployment cannot be a prize vault");
            }
          }),
          envPrize.envLayer,
        );
      } finally {
        yield* envPrize.cleanup();
      }
    }).pipe(Effect.provide(webCrypto)),
  );

  it.effect("freshEvmSignature refuses when chain admission, authority rotation, cap drop, window close, or project restriction occurs during signing with unchanged messageHex", () =>
    Effect.gen(function* () {
      const basePhase: RpcPhaseState = {
        height: 10,
        timestamp: opensAt + 100,
        authority: SIGNER_ADDR,
        cap: 50_000_000n,
        admittedRoot: ZERO_WORD as Bytes32,
        admittedTotal: 0n,
        admittedRemaining: 0n,
        sourceSequence: 0n,
      };

      const scenarios: ReadonlyArray<{ readonly name: string; readonly second: RpcPhaseState }> = [
        {
          name: "admitted during signing",
          second: { ...basePhase, height: 11, timestamp: opensAt + 120, admittedRoot: `0x${"ab".repeat(32)}` as Bytes32, admittedTotal: 5_000_000n, admittedRemaining: 5_000_000n },
        },
        {
          name: "authority rotated during signing",
          second: { ...basePhase, height: 11, timestamp: opensAt + 120, authority: OTHER_ADDR },
        },
        {
          name: "cap dropped below wholeGross during signing",
          second: { ...basePhase, height: 11, timestamp: opensAt + 120, cap: 1_000_000n },
        },
        {
          name: "window closed during signing",
          second: { ...basePhase, height: 11, timestamp: closesAt },
        },
      ];

      for (const scenario of scenarios) {
        const env = yield* setupMonthEnv({ manifestVault: VAULT_LOWER, phases: [basePhase, scenario.second] });
        try {
          yield* Effect.provide(
            Effect.gen(function* () {
              const result = yield* Effect.result(attestEvmMonth(env.request, env.now));
              assert.strictEqual(result._tag, "Failure", `expected failure for ${scenario.name}`);
              if (result._tag === "Failure") {
                assert.instanceOf(result.failure, MonthlyRefused);
                assert.strictEqual(result.failure.reason, "Monthly authorization changed during signing");
              }
            }),
            env.envLayer,
          );
        } finally {
          yield* env.cleanup();
        }
      }

      const restrictedRef = { value: false };
      const envRestrict = yield* setupMonthEnv({
        manifestVault: VAULT_LOWER,
        phases: [basePhase, { ...basePhase, height: 11, timestamp: opensAt + 120 }],
        restrictedRef,
        onHead: (callIndex) => {
          if (callIndex >= 2) restrictedRef.value = true;
        },
      });
      try {
        yield* Effect.provide(
          Effect.gen(function* () {
            const result = yield* Effect.result(attestEvmMonth(envRestrict.request, envRestrict.now));
            assert.strictEqual(result._tag, "Failure", "expected failure when project restricted during signing");
            if (result._tag === "Failure") {
              assert.instanceOf(result.failure, MonthlyRefused);
              assert.strictEqual(result.failure.reason, "Monthly authorization changed during signing");
            }
          }),
          envRestrict.envLayer,
        );
      } finally {
        yield* envRestrict.cleanup();
      }

      const envDigest = yield* setupMonthEnv({ manifestVault: VAULT_LOWER, phases: [basePhase] });
      try {
        yield* Effect.provide(
          Effect.gen(function* () {
            const dep = yield* reviewedDeployment(network, VAULT_LOWER, "SignMonthlyRoot");
            const upperDep = { ...dep, identityAuthority: dep.identityAuthority.toUpperCase() as EvmAddress };
            const sig = yield* signEscrowDigest(upperDep, `0x${"42".repeat(32)}` as Bytes32);
            assert.isTrue(/^0x[0-9a-f]{130}$/u.test(sig));
          }),
          envDigest.envLayer,
        );
      } finally {
        yield* envDigest.cleanup();
      }
    }).pipe(Effect.provide(webCrypto)),
  );
});
