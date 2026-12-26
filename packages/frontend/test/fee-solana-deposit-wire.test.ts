// spec/frontend/feePages.md, "Story: Pay a refundable deposit for a pull request or a private report from any wallet"
import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import { Effect, Layer } from "effect";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import { afterEach, describe, expect, it } from "vitest";
import { walletChoiceServicesOver } from "../src/wallets/core/discovery.vibe";
import type { WalletSource } from "../src/wallets/core/injected.ts";
import { connectSolana } from "../src/wallets/core/solana.vibe";
import {
  type SolanaFeePlan,
  type SolanaFeeSubject,
  type SolanaFeeWay,
  type SolanaReclaimPlan,
  reviewSolanaFee,
  reviewSolanaReclaim,
  sendSolanaFee,
  sendSolanaReclaim,
} from "../src/wallets/fee/solanaDeposit.vibe";
import { decodeBase64Bytes } from "../src/wallets/fee/solanaFeeHelpers.ts";

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

const walletAddress = "11111111111111111111111111111111";
const mintAddress = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const programAddress = "4St4KPBhaHZw29gEaqstU9TzYHRfXLq7aat932r1uzW7";
const depositAddress = "22222222222222222222222222222222";
const blockhash = "33333333333333333333333333333333";

const subject: SolanaFeeSubject = {
  repositoryId: "5150",
  pullNumber: 1,
  item: `0x${"ab".repeat(32)}`,
};

const way: SolanaFeeWay = {
  network: "solana-mainnet",
  programId: programAddress,
  token: mintAddress,
  symbol: "USDC",
  decimals: 6,
  amount: "2000000",
  minimumAccepted: "2000000",
  keptTo: depositAddress,
  kind: "stable",
};

function toBase64(bytes: Uint8Array): string {
  let raw = "";
  for (let i = 0; i < bytes.length; i++) raw += String.fromCharCode(bytes[i] ?? 0);
  return btoa(raw);
}

function legacyMessage(numSigners = 1, readonlySigned = 0, keyCount = 1): Uint8Array {
  const out = new Uint8Array(69);
  out[0] = numSigners;
  out[1] = readonlySigned;
  out[2] = 0;
  out[3] = keyCount;
  out.fill(0x44, 4, 36);
  out.fill(0x55, 36, 68);
  out[68] = 0;
  return out;
}

function v0Message(version = 0x80, numSigners = 1, readonlySigned = 0, keyCount = 1): Uint8Array {
  const out = new Uint8Array(71);
  out[0] = version;
  out[1] = numSigners;
  out[2] = readonlySigned;
  out[3] = 0;
  out[4] = keyCount;
  out.fill(0x66, 5, 37);
  out.fill(0x77, 37, 69);
  out[69] = 0;
  out[70] = 0;
  return out;
}

function wrapUnsigned(message: Uint8Array): Uint8Array {
  const out = new Uint8Array(65 + message.length);
  out[0] = 1;
  out.set(message, 65);
  return out;
}

function jsonClient(reply: unknown) {
  return Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.makeWith<HttpClientError.HttpClientError, never, HttpClientError.HttpClientError, never>(
      (requestEffect) => Effect.map(requestEffect, (request) =>
        HttpClientResponse.fromWeb(
          request,
          new Response(JSON.stringify(reply), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        ),
      ),
      (request) => Effect.succeed(request),
    ),
  );
}

function fakeSolanaWallet() {
  const sent: Uint8Array[] = [];
  const chains = ["solana:mainnet"] as const;
  const publicKey = new Uint8Array(32);
  const account: WalletAccount = Object.freeze({
    address: walletAddress,
    publicKey,
    chains,
    features: ["solana:signMessage", "solana:signAndSendTransaction"] as const,
  });
  const wallet = {
    version: "1.0.0" as const,
    name: "Test Solana Wallet",
    icon: "data:image/svg+xml,<svg/>" as const,
    chains,
    accounts: [account] as ReadonlyArray<WalletAccount>,
    features: {
      "standard:connect": {
        version: "1.0.0" as const,
        connect: () => Promise.resolve({ accounts: wallet.accounts }),
      },
      "standard:events": {
        version: "1.0.0" as const,
        on: () => () => undefined,
      },
      "solana:signMessage": {
        version: "1.0.0" as const,
        signMessage: () => Promise.reject(new Error("unused")),
      },
      "solana:signAndSendTransaction": {
        version: "1.0.0" as const,
        supportedTransactionVersions: ["legacy", 0] as const,
        signAndSendTransaction: (...inputs: ReadonlyArray<{ readonly transaction: Uint8Array }>) =>
          Promise.resolve(inputs.map(({ transaction }) => {
            sent.push(Uint8Array.from(transaction));
            return { signature: new Uint8Array(64).fill(9) };
          })),
      },
    },
  };
  const source: WalletSource = {
    listen: () => ({
      announcements: [],
      standard: () => [wallet as unknown as Wallet],
      changed: () => new Promise<void>(() => undefined),
      stop: () => undefined,
    }),
    legacyEvm: () => [],
    legacySolana: () => [],
  };
  cleanups.push(getWallets().register(wallet as unknown as Wallet));
  return { sent, layer: walletChoiceServicesOver(source) };
}

async function runSend<A, E>(
  wallet: ReturnType<typeof fakeSolanaWallet>,
  action: (connection: { readonly id: number; readonly address: string }) => Effect.Effect<A, E, ReturnType<typeof fakeSolanaWallet>["layer"] extends Layer.Layer<infer R, infer _E2, infer _In2> ? R : never>,
) {
  return Effect.runPromise(
    Effect.gen(function* () {
      const connection = yield* connectSolana(1);
      return yield* action(connection);
    }).pipe(Effect.provide(wallet.layer)),
  );
}

describe("Solana fee deposit and reclaim wire format (spec/frontend/feePages.md, \"Story: Pay a refundable deposit for a pull request or a private report from any wallet\")", () => {
  it("prefers transaction over messageBase64 on reviewSolanaFee and sends unsigned wire bytes", async () => {
    const msg = legacyMessage();
    const otherMsg = legacyMessage(1, 0, 2);
    const expected = wrapUnsigned(msg);
    const wallet = fakeSolanaWallet();
    const plan = await Effect.runPromise(
      reviewSolanaFee(subject, way, walletAddress).pipe(
        Effect.provide(jsonClient({
          plan: {
            messageBase64: toBase64(otherMsg),
            transaction: toBase64(expected),
            blockhash,
            lastValidBlockHeight: 100,
            feeLamports: "5000",
          },
        })),
      ),
    );
    expect(decodeBase64Bytes(plan.transaction)).toEqual(expected);
    await runSend(wallet, (connection) => sendSolanaFee(connection, plan));
    expect(wallet.sent).toEqual([expected]);
  });

  it("wraps raw legacy messageBase64 on reviewSolanaFee when transaction is omitted", async () => {
    const msg = legacyMessage();
    const expected = wrapUnsigned(msg);
    const wallet = fakeSolanaWallet();
    const plan = await Effect.runPromise(
      reviewSolanaFee(subject, way, walletAddress).pipe(
        Effect.provide(jsonClient({
          plan: {
            messageBase64: toBase64(msg),
            blockhash,
            lastValidBlockHeight: 100,
            feeLamports: "5000",
          },
        })),
      ),
    );
    expect(decodeBase64Bytes(plan.transaction)).toEqual(expected);
    await runSend(wallet, (connection) => sendSolanaFee(connection, plan));
    expect(wallet.sent).toEqual([expected]);
  });

  it("wraps raw v0 messageBase64 and passes through already unsigned v0 transaction without double wrapping", async () => {
    const msg = v0Message();
    const expected = wrapUnsigned(msg);
    const wallet = fakeSolanaWallet();
    const fromMessage = await Effect.runPromise(
      reviewSolanaFee(subject, way, walletAddress).pipe(
        Effect.provide(jsonClient({
          plan: {
            messageBase64: toBase64(msg),
            blockhash,
            lastValidBlockHeight: 100,
            feeLamports: "5000",
          },
        })),
      ),
    );
    const fromUnsigned = await Effect.runPromise(
      reviewSolanaFee(subject, way, walletAddress).pipe(
        Effect.provide(jsonClient({
          plan: {
            transaction: toBase64(expected),
            blockhash,
            lastValidBlockHeight: 100,
            feeLamports: "5000",
          },
        })),
      ),
    );
    expect(decodeBase64Bytes(fromMessage.transaction)).toEqual(expected);
    expect(decodeBase64Bytes(fromUnsigned.transaction)).toEqual(expected);
    await runSend(wallet, (connection) => sendSolanaFee(connection, fromMessage));
    await runSend(wallet, (connection) => sendSolanaFee(connection, fromUnsigned));
    expect(wallet.sent).toEqual([expected, expected]);
  });

  it("wraps raw legacy message bytes passed directly to sendSolanaFee", async () => {
    const msg = legacyMessage();
    const expected = wrapUnsigned(msg);
    const wallet = fakeSolanaWallet();
    const plan: SolanaFeePlan = {
      wallet: walletAddress,
      nonce: "1",
      amount: "2000000",
      blockhash,
      lastValidBlockHeight: 100,
      transaction: toBase64(msg),
      networkFeeLamports: "5000",
      rentLamports: "2500000",
      deposit: depositAddress,
    };
    await runSend(wallet, (connection) => sendSolanaFee(connection, plan));
    expect(wallet.sent).toEqual([expected]);
  });

  it("prefers transaction and wraps legacy/v0 message bytes for reviewSolanaReclaim and sendSolanaReclaim", async () => {
    const legacy = legacyMessage();
    const expectedLegacy = wrapUnsigned(legacy);
    const v0 = v0Message();
    const expectedV0 = wrapUnsigned(v0);
    const wallet = fakeSolanaWallet();
    const preferred = await Effect.runPromise(
      reviewSolanaReclaim(subject, way, walletAddress, depositAddress).pipe(
        Effect.provide(jsonClient({
          plan: {
            messageBase64: toBase64(legacyMessage(1, 0, 2)),
            transaction: toBase64(expectedLegacy),
            blockhash,
            lastValidBlockHeight: 100,
            feeLamports: "5000",
            deposit: depositAddress,
            mint: mintAddress,
            amount: "2000000",
          },
        })),
      ),
    );
    const fallback = await Effect.runPromise(
      reviewSolanaReclaim(subject, way, walletAddress, depositAddress).pipe(
        Effect.provide(jsonClient({
          plan: {
            messageBase64: toBase64(legacy),
            blockhash,
            lastValidBlockHeight: 100,
            feeLamports: "5000",
            deposit: depositAddress,
            mint: mintAddress,
            amount: "2000000",
          },
        })),
      ),
    );
    const directV0: SolanaReclaimPlan = {
      ...fallback,
      transaction: toBase64(v0),
    };
    expect(decodeBase64Bytes(preferred.transaction)).toEqual(expectedLegacy);
    expect(decodeBase64Bytes(fallback.transaction)).toEqual(expectedLegacy);
    await runSend(wallet, (connection) => sendSolanaReclaim(connection, preferred));
    await runSend(wallet, (connection) => sendSolanaReclaim(connection, fallback));
    await runSend(wallet, (connection) => sendSolanaReclaim(connection, directV0));
    expect(wallet.sent).toEqual([expectedLegacy, expectedLegacy, expectedV0]);
  });

  it("refuses malformed, empty, truncated, multi-signer, readonly-signer, and unknown-version payloads", async () => {
    const validLegacy = legacyMessage();
    const invalidPayloads: ReadonlyArray<Readonly<Record<string, unknown>>> = [
      { transaction: "", messageBase64: toBase64(validLegacy) },
      { messageBase64: "" },
      { messageBase64: toBase64(validLegacy.subarray(0, 68)) },
      { messageBase64: toBase64(v0Message().subarray(0, 70)) },
      { messageBase64: toBase64(legacyMessage(2, 0, 2)) },
      { messageBase64: toBase64(legacyMessage(1, 1, 1)) },
      { messageBase64: toBase64(v0Message(0x81, 1, 0, 1)) },
      { transaction: toBase64(wrapUnsigned(legacyMessage(2, 0, 2))) },
      { transaction: toBase64(new Uint8Array([2, ...new Uint8Array(128), ...legacyMessage(2, 0, 2)])) },
    ];
    for (const extra of invalidPayloads) {
      const outcome = await Effect.runPromise(
        reviewSolanaFee(subject, way, walletAddress).pipe(
          Effect.provide(jsonClient({
            plan: {
              blockhash,
              lastValidBlockHeight: 100,
              feeLamports: "5000",
              ...extra,
            },
          })),
          Effect.flip,
        ),
      );
      expect(outcome.message).toBe("The fee review response is invalid.");
    }
  });
});
