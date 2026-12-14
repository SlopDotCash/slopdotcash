// spec/fees/submissionFeeSends.md, "The resolver signs only resolveMany for due deposits on the published contract, inside its native ceilings"; spec/fees/submissionFeeSends.md, "Off is inert, dry_run signs nothing, live needs the key"
import { Effect, Redacted } from "effect";
import { type Address, type Hex, parseTransaction } from "viem";
import { describe, expect, it } from "vitest";
import { depositContract, networkTerms } from "../gen/backend__submissionFeeTerms.ts";
import { maxSafeWei } from "../gen/fees__submissionFeeSends.ts";
import { resolverSigner, SubmissionFeeSignersLive } from "../src/signer/resolver.vibe";
import { type ResolveTransaction, resolveCalldata } from "../src/submissionFee/abi.ts";
import { SubmissionFeeSigners } from "../src/submissionFee/chain.vibe";
import { STANDING_DEPOSIT_CONTRACT, STANDING_DEPOSIT_LEDGER, STANDING_DEPOSIT_NETWORK } from "../src/submissionFee/standingTerms.ts";

const testPrivateKey = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";
const testSolanaSeedHex = "11".repeat(32);

function makeValidBaseTx(overrides: Partial<ResolveTransaction> = {}): ResolveTransaction {
  return {
    chainId: networkTerms("base-mainnet").chainId,
    to: depositContract as Address,
    data: resolveCalldata([{ id: 1, refund: true }, { id: 2, refund: false }]),
    nonce: 0,
    gas: 100_000n,
    maxFeePerGas: 1_000_000_000n,
    maxPriorityFeePerGas: 100_000_000n,
    ...overrides,
  };
}

async function expectTypedFailure<A, E>(eff: Effect.Effect<A, E>, expectedTag: string) {
  const outcome = await Effect.runPromise(Effect.result(eff));
  expect(outcome._tag).toBe("Failure");
  if (outcome._tag === "Failure") {
    expect((outcome.failure as { readonly _tag?: string })._tag).toBe(expectedTag);
  }
}

describe('resolverSigner fail-closed bounds (spec/fees/submissionFeeSends.md, "The resolver signs only resolveMany for due deposits on the published contract, inside its native ceilings"; spec/fees/submissionFeeSends.md, "Off is inert, dry_run signs nothing, live needs the key")', () => {
  it("refuses unregistered or malformed EVM networks and non-Redacted or non-string secrets without defecting", async () => {
    const validSecret = Redacted.make(testPrivateKey);
    const revokedSecret = Proxy.revocable(validSecret, {});
    revokedSecret.revoke();

    for (const badNetwork of ["unknown-network", "solana-mainnet", "", "base-mainnet ", null as unknown as string, 123 as unknown as string]) {
      await expectTypedFailure(resolverSigner(badNetwork, validSecret), "SubmissionFeeConfigInvalid");
    }

    for (const badSecret of [
      null as unknown as Redacted.Redacted<string>,
      undefined as unknown as Redacted.Redacted<string>,
      testPrivateKey as unknown as Redacted.Redacted<string>,
      Redacted.make(123 as unknown as string),
      Redacted.make(null as unknown as string),
      revokedSecret.proxy,
    ]) {
      await expectTypedFailure(resolverSigner("base-mainnet", badSecret), "SubmissionFeeConfigInvalid");
    }

    const solanaService = await Effect.runPromise(
      Effect.provide(
        Effect.gen(function* () {
          return yield* SubmissionFeeSigners;
        }),
        SubmissionFeeSignersLive,
      ),
    );

    const revokedSeed = Proxy.revocable(Redacted.make(testSolanaSeedHex), {});
    revokedSeed.revoke();
    const coercingObject = { toString: () => testSolanaSeedHex };

    for (const badSeed of [
      null as unknown as Redacted.Redacted<string>,
      undefined as unknown as Redacted.Redacted<string>,
      testSolanaSeedHex as unknown as Redacted.Redacted<string>,
      Redacted.make(123 as unknown as string),
      Redacted.make(coercingObject as unknown as string),
      revokedSeed.proxy,
    ]) {
      expect(solanaService.solana(badSeed)).toBeUndefined();
    }

    const validSolana = solanaService.solana(Redacted.make(testSolanaSeedHex));
    expect(validSolana).toBeDefined();
    expect(validSolana?.address.length).toBeGreaterThan(20);
    expect(validSolana?.sign(new Uint8Array([1, 2, 3])).length).toBe(64);
  });

  it("refuses non-positive, misordered, or above-maxSafeWei gas parameters, invalid nonces, and trailing-byte calldata", async () => {
    const signer = await Effect.runPromise(resolverSigner("base-mainnet", Redacted.make(testPrivateKey)));
    const validTx = makeValidBaseTx();

    const signed = await Effect.runPromise(signer.sign(validTx));
    const parsed = parseTransaction(signed);
    expect(parsed.to?.toLowerCase()).toBe(depositContract.toLowerCase());
    expect(parsed.chainId).toBe(networkTerms("base-mainnet").chainId);
    expect(parsed.gas).toBe(100_000n);

    const overMaxSafeFee = BigInt(maxSafeWei) / 100_000n + 1n;
    const badCases: ResolveTransaction[] = [
      makeValidBaseTx({ gas: 0n }),
      makeValidBaseTx({ gas: -1n }),
      makeValidBaseTx({ maxFeePerGas: 0n }),
      makeValidBaseTx({ maxFeePerGas: -1n }),
      makeValidBaseTx({ maxPriorityFeePerGas: -1n }),
      makeValidBaseTx({ maxFeePerGas: 1_000_000_000n, maxPriorityFeePerGas: 1_000_000_001n }),
      makeValidBaseTx({ gas: 100_000n, maxFeePerGas: overMaxSafeFee, maxPriorityFeePerGas: 1n }),
      makeValidBaseTx({ nonce: -1 }),
      makeValidBaseTx({ nonce: 1.5 }),
      makeValidBaseTx({ nonce: Number.NaN }),
      makeValidBaseTx({ data: `${validTx.data}deadbeef` as Hex }),
      makeValidBaseTx({ chainId: networkTerms("robinhood-mainnet").chainId }),
      makeValidBaseTx({ to: STANDING_DEPOSIT_CONTRACT as Address }),
      makeValidBaseTx({ data: resolveCalldata([{ id: 2, refund: true }, { id: 1, refund: false }]) }),
      makeValidBaseTx({ data: resolveCalldata([]) }),
    ];

    for (const badTx of badCases) {
      await expectTypedFailure(signer.sign(badTx), "ResolverSignRefused");
    }
  });

  it("rejects inherited, getter-backed, array, and revoked-proxy transaction carriers while preserving null-prototype carriers and standing ledger signing", async () => {
    const signer = await Effect.runPromise(resolverSigner("base-mainnet", Redacted.make(testPrivateKey)));
    const validTx = makeValidBaseTx();

    const inheritedTx = Object.create(validTx) as ResolveTransaction;
    const getterTx = { ...validTx };
    Object.defineProperty(getterTx, "gas", {
      get: () => 100_000n,
      enumerable: true,
      configurable: true,
    });
    const arrayTx = Object.assign([], validTx) as unknown as ResolveTransaction;
    const revokedTx = Proxy.revocable(validTx, {});
    revokedTx.revoke();

    for (const hostileTx of [
      null as unknown as ResolveTransaction,
      undefined as unknown as ResolveTransaction,
      inheritedTx,
      getterTx,
      arrayTx,
      revokedTx.proxy,
    ]) {
      await expectTypedFailure(signer.sign(hostileTx), "ResolverSignRefused");
    }

    const nullProtoTx = Object.assign(Object.create(null), validTx) as ResolveTransaction;
    const signedNullProto = await Effect.runPromise(signer.sign(nullProtoTx));
    expect(signedNullProto.startsWith("0x")).toBe(true);

    const standingSigner = await Effect.runPromise(
      resolverSigner(STANDING_DEPOSIT_LEDGER, Redacted.make(` ${testPrivateKey} `)),
    );
    const standingChainId = networkTerms(STANDING_DEPOSIT_NETWORK).chainId;
    const standingTx = makeValidBaseTx({
      chainId: standingChainId,
      to: STANDING_DEPOSIT_CONTRACT as Address,
    });
    const signedStanding = await Effect.runPromise(standingSigner.sign(standingTx));
    expect(parseTransaction(signedStanding).to?.toLowerCase()).toBe(STANDING_DEPOSIT_CONTRACT.toLowerCase());

    await expectTypedFailure(
      standingSigner.sign(makeValidBaseTx({ chainId: standingChainId, to: depositContract as Address })),
      "ResolverSignRefused",
    );
  });
});
