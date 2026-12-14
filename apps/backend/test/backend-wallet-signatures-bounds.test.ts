import { describe, expect, it } from "vitest";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { personalMessageDigest, recoverPersonalSign } from "@repo/platform/chain/evm";
import { base64Encode } from "@repo/platform/chain/solana";
import { ed25519Sign, utf8, webCrypto } from "@repo/platform/crypto";
import { Effect, Redacted } from "effect";
import {
  assertPossessionChallenge,
  paymentSigner,
  possessionAudience,
  possessionKind,
  possessionMessage,
  possessionSchemaVersion,
  signableSolanaAddress,
  solanaKey,
  verifyPossession,
  walletAddressValid,
  type PossessionChallenge,
} from "../src/wallets/signatures.vibe";

const SOLANA_JWK = JSON.stringify({
  kty: "OKP",
  crv: "Ed25519",
  d: "nWGxne_9WmC6hEr0kuwsxERJxWl7MmkZcDusAxyuf2A",
  x: "11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo",
});
const SOLANA_ADDRESS = "FVen3X669xLzsi6N2V91DoiyzHzg1uAgqiT8jZ9nS96Z";
const EVM_PRIVATE_KEY = new Uint8Array(32).fill(0x11);

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function signEvmPersonal(message: string): { readonly address: string; readonly mixedCase: string; readonly signature: string } {
  const digest = hexToBytes(personalMessageDigest(message));
  const raw = secp256k1.sign(digest, EVM_PRIVATE_KEY, { prehash: false, format: "recovered" });
  const recovery = raw[0] ?? 0;
  const sig = `0x${bytesToHex(raw.slice(1))}${(recovery + 27).toString(16)}`;
  const recovered = recoverPersonalSign(message, sig);
  if (recovered === undefined) throw new Error("failed to recover test EVM signature");
  return { address: recovered.toLowerCase(), mixedCase: recovered, signature: sig };
}

function makeChallenge(): PossessionChallenge {
  return {
    kind: possessionKind,
    schemaVersion: possessionSchemaVersion,
    audience: possessionAudience,
    challengeId: "a".repeat(32),
    claimId: "claim_01",
    githubActorId: "12345",
    address: SOLANA_ADDRESS,
    issuedAt: "2026-12-14T12:00:00.000Z",
    expiresAt: "2026-12-14T12:15:00.000Z",
  };
}

async function runWithCrypto<A, E>(eff: Effect.Effect<A, E, unknown>) {
  return Effect.runPromise(
    Effect.result(eff.pipe(Effect.provide(webCrypto)) as Effect.Effect<A, E, never>),
  );
}

describe('wallet signature validation and possession proof bounds (spec/backend/wallets.md, "The server issues an expiring challenge for the exact current registry claim"; spec/backend/wallets.md, "Registration appends an immutable successor or returns the current registry row")', () => {
  it("rejects non-finite and non-number timestamps in verifyPossession instead of bypassing expiry", async () => {
    const challenge = makeChallenge();
    const message = possessionMessage(challenge);
    const sigBytes = await Effect.runPromise(
      ed25519Sign(Redacted.make(SOLANA_JWK), utf8(message)).pipe(Effect.provide(webCrypto)),
    );
    const signature = base64Encode(sigBytes);
    const issuedMs = Date.parse(challenge.issuedAt);

    const valid = await runWithCrypto(
      verifyPossession({
        challenge,
        signature,
        claimId: challenge.claimId,
        githubActorId: challenge.githubActorId,
        address: challenge.address,
        now: issuedMs + 60_000,
      }),
    );
    expect(valid._tag).toBe("Success");

    for (const badNow of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, "2026-12-14T12:01:00.000Z", null, undefined]) {
      const outcome = await runWithCrypto(
        verifyPossession({
          challenge,
          signature,
          claimId: challenge.claimId,
          githubActorId: challenge.githubActorId,
          address: challenge.address,
          now: badNow as unknown as number,
        }),
      );
      expect(outcome._tag).toBe("Failure");
    }
  });

  it("rejects unknown chains, non-canonical EVM addresses, and non-string inputs in walletAddressValid and paymentSigner", async () => {
    const message = "Slop payout wallet authorization test";
    const evm = signEvmPersonal(message);

    expect(walletAddressValid("Base", evm.address)).toBe(true);
    expect(walletAddressValid("Ethereum", evm.address)).toBe(true);
    expect(walletAddressValid("Robinhood", evm.address)).toBe(true);
    expect(walletAddressValid("Solana", SOLANA_ADDRESS)).toBe(true);

    expect(walletAddressValid("Polygon" as unknown as "Base", evm.address)).toBe(false);
    expect(walletAddressValid("solana" as unknown as "Base", evm.address)).toBe(false);
    expect(walletAddressValid("" as unknown as "Base", evm.address)).toBe(false);
    expect(walletAddressValid("Base", null as unknown as string)).toBe(false);
    expect(walletAddressValid("Solana", undefined as unknown as string)).toBe(false);
    expect(solanaKey(null as unknown as string)).toBeUndefined();
    expect(signableSolanaAddress(null as unknown as string)).toBe(false);

    const okEvm = await runWithCrypto(paymentSigner("Base", evm.address, message, evm.signature));
    expect(okEvm._tag === "Success" ? okEvm.success : null).toBe(evm.address);

    const unknownChain = await runWithCrypto(
      paymentSigner("Polygon" as unknown as "Base", evm.address, message, evm.signature),
    );
    expect(unknownChain._tag === "Success" ? unknownChain.success : null).toBe("");

    const lowerSolanaChain = await runWithCrypto(
      paymentSigner("solana" as unknown as "Base", evm.address, message, evm.signature),
    );
    expect(lowerSolanaChain._tag === "Success" ? lowerSolanaChain.success : null).toBe("");

    const nonCanonicalEvm = await runWithCrypto(
      paymentSigner("Base", evm.mixedCase.toUpperCase().replace("0X", "0x"), message, evm.signature),
    );
    expect(nonCanonicalEvm._tag === "Success" ? nonCanonicalEvm.success : null).toBe("");

    const badArgTypes = await runWithCrypto(
      paymentSigner("Base", null as unknown as string, message, evm.signature),
    );
    expect(badArgTypes._tag === "Success" ? badArgTypes.success : null).toBe("");

    const badSolanaTypes = await runWithCrypto(
      paymentSigner("Solana", SOLANA_ADDRESS, null as unknown as string, undefined as unknown as string),
    );
    expect(badSolanaTypes._tag === "Success" ? badSolanaTypes.success : null).toBe("");
  });

  it("rejects non-plain, inherited, getter, and revoked-proxy carriers in assertPossessionChallenge and verifyPossession while accepting null-prototype records", async () => {
    const challenge = makeChallenge();
    const message = possessionMessage(challenge);
    const sigBytes = await Effect.runPromise(
      ed25519Sign(Redacted.make(SOLANA_JWK), utf8(message)).pipe(Effect.provide(webCrypto)),
    );
    const signature = base64Encode(sigBytes);
    const now = Date.parse(challenge.issuedAt) + 1_000;

    const nullProtoChallenge: Record<string, unknown> = Object.assign(
      Object.create(null) as Record<string, unknown>,
      challenge,
    );
    const nullProtoInput: Record<string, unknown> = Object.assign(
      Object.create(null) as Record<string, unknown>,
      {
        challenge: nullProtoChallenge,
        signature,
        claimId: challenge.claimId,
        githubActorId: challenge.githubActorId,
        address: challenge.address,
        now,
      },
    );
    const nullProtoResult = await runWithCrypto(
      verifyPossession(nullProtoInput as unknown as Parameters<typeof verifyPossession>[0]),
    );
    expect(nullProtoResult._tag).toBe("Success");

    class ChallengeBox {
      kind = challenge.kind;
      schemaVersion = challenge.schemaVersion;
      audience = challenge.audience;
      challengeId = challenge.challengeId;
      claimId = challenge.claimId;
      githubActorId = challenge.githubActorId;
      address = challenge.address;
      issuedAt = challenge.issuedAt;
      expiresAt = challenge.expiresAt;
    }
    const classResult = await runWithCrypto(assertPossessionChallenge(new ChallengeBox()));
    expect(classResult._tag).toBe("Failure");

    const getterChallenge: Record<string, unknown> = { ...challenge };
    Object.defineProperty(getterChallenge, "address", {
      enumerable: true,
      get() {
        throw new Error("hostile getter");
      },
    });
    const getterResult = await runWithCrypto(assertPossessionChallenge(getterChallenge));
    expect(getterResult._tag).toBe("Failure");

    const revokedChallenge = Proxy.revocable({ ...challenge }, {});
    revokedChallenge.revoke();
    const revokedChallengeResult = await runWithCrypto(assertPossessionChallenge(revokedChallenge.proxy));
    expect(revokedChallengeResult._tag).toBe("Failure");

    const inheritedInput = Object.create({
      claimId: challenge.claimId,
      githubActorId: challenge.githubActorId,
      address: challenge.address,
      now,
      signature,
    }) as Record<string, unknown>;
    inheritedInput.challenge = challenge;
    const inheritedResult = await runWithCrypto(
      verifyPossession(inheritedInput as unknown as Parameters<typeof verifyPossession>[0]),
    );
    expect(inheritedResult._tag).toBe("Failure");

    const revokedInput = Proxy.revocable(
      {
        challenge,
        signature,
        claimId: challenge.claimId,
        githubActorId: challenge.githubActorId,
        address: challenge.address,
        now,
      },
      {},
    );
    revokedInput.revoke();
    const revokedInputResult = await runWithCrypto(verifyPossession(revokedInput.proxy));
    expect(revokedInputResult._tag).toBe("Failure");

    const nullInputResult = await runWithCrypto(verifyPossession(null as unknown as Parameters<typeof verifyPossession>[0]));
    expect(nullInputResult._tag).toBe("Failure");
  });
});
