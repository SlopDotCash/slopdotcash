import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Effect, Layer, Redacted } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { SYSTEM_PROGRAM, SolanaRpc, address, base64Encode, solanaRpc } from "../src/chain/solana.vibe";
import { ASSOCIATED_TOKEN_PROGRAM, TOKEN_PROGRAM, blockFromRpc, encodeTransaction, signatureOf, simulationFromRpc, statusesFromRpc, transactionFromRpc, type Blockhash } from "../src/chain/solanaWire.ts";
import { outbound } from "../src/http.vibe";

const mainnetGenesis = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";

const rpcAccountFixture = {
  owner: SYSTEM_PROGRAM,
  lamports: 1_000_000,
  data: [base64Encode(Uint8Array.of(1, 2, 3)), "base64"],
  executable: false,
} as const;

describe("simulationFromRpc and SolanaRpc.simulate", () => {
  let server: Server | undefined;

  afterEach(async () => {
    if (server !== undefined) {
      const active = server;
      server = undefined;
      await new Promise<void>((resolve, reject) => {
        active.close((error) => (error === undefined || error === null ? resolve() : reject(error)));
      });
    }
  });

  it('decodes failed simulateTransaction replies whose accounts field is null or omitted while rejecting missing or mismatched accounts on success (spec/settlement/solanaScan.md, "Stale or partial work leaves the authoritative prefix intact")', () => {
    const failedNullAccounts = simulationFromRpc(
      {
        context: { slot: 101 },
        value: {
          err: { InstructionError: [0, { Custom: 6001 }] },
          accounts: null,
          unitsConsumed: 1500,
        },
      },
      2,
    );
    expect(failedNullAccounts).toEqual({
      kind: "decoded",
      value: {
        slot: 101,
        err: true,
        failure: '{"InstructionError":[0,{"Custom":6001}]}',
        accounts: [],
        unitsConsumed: 1500,
      },
    });

    const failedOmittedAccounts = simulationFromRpc(
      {
        context: { slot: 102 },
        value: {
          err: "AccountNotFound",
        },
      },
      1,
    );
    expect(failedOmittedAccounts).toEqual({
      kind: "decoded",
      value: {
        slot: 102,
        err: true,
        failure: '"AccountNotFound"',
        accounts: [],
        unitsConsumed: undefined,
      },
    });

    const failedWithMatchingAccounts = simulationFromRpc(
      {
        context: { slot: 103 },
        value: {
          err: { InstructionError: [1, "InvalidArgument"] },
          accounts: [null, rpcAccountFixture],
        },
      },
      2,
    );
    expect(failedWithMatchingAccounts.kind).toBe("decoded");
    if (failedWithMatchingAccounts.kind === "decoded") {
      expect(failedWithMatchingAccounts.value.err).toBe(true);
      expect(failedWithMatchingAccounts.value.accounts[0]).toBeUndefined();
      expect(failedWithMatchingAccounts.value.accounts[1]?.lamports).toBe(1_000_000n);
    }

    const failedWithWrongArrayLength = simulationFromRpc(
      {
        context: { slot: 104 },
        value: {
          err: { InstructionError: [0, "InvalidArgument"] },
          accounts: [null],
        },
      },
      2,
    );
    expect(failedWithWrongArrayLength).toEqual({
      kind: "malformed",
      issue: "simulated account count differs from the request",
    });

    const succeededNullAccounts = simulationFromRpc(
      {
        context: { slot: 105 },
        value: {
          err: null,
          accounts: null,
        },
      },
      1,
    );
    expect(succeededNullAccounts).toEqual({
      kind: "malformed",
      issue: "simulated account count differs from the request",
    });

    const succeededOmittedAccounts = simulationFromRpc(
      {
        context: { slot: 106 },
        value: {
          err: null,
        },
      },
      1,
    );
    expect(succeededOmittedAccounts).toEqual({
      kind: "malformed",
      issue: "simulated account count differs from the request",
    });

    const succeededZeroRequestedNull = simulationFromRpc(
      {
        context: { slot: 107 },
        value: {
          err: null,
          accounts: null,
        },
      },
      0,
    );
    expect(succeededZeroRequestedNull).toEqual({
      kind: "decoded",
      value: {
        slot: 107,
        err: false,
        failure: undefined,
        accounts: [],
        unitsConsumed: undefined,
      },
    });

    const succeededUnsolicitedAccount = simulationFromRpc(
      {
        context: { slot: 108 },
        value: {
          err: null,
          accounts: [rpcAccountFixture],
        },
      },
      0,
    );
    expect(succeededUnsolicitedAccount).toEqual({
      kind: "malformed",
      issue: "simulated account count differs from the request",
    });
  });

  it('returns err:true from SolanaRpc.simulate instead of RpcMalformed when a live RPC answers a failed simulation with accounts:null (spec/settlement/solanaScan.md, "Stale or partial work leaves the authoritative prefix intact")', async () => {
    let mode: "failedNull" | "succeededNull" = "failedNull";
    server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
          readonly id: number;
          readonly method: string;
        };
        res.writeHead(200, { "content-type": "application/json" });
        if (body.method === "getGenesisHash") {
          res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: mainnetGenesis }));
          return;
        }
        if (body.method === "simulateTransaction") {
          const value =
            mode === "failedNull"
              ? { err: { InstructionError: [0, { Custom: 6001 }] }, accounts: null, unitsConsumed: 4200 }
              : { err: null, accounts: null, unitsConsumed: 4200 };
          res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: { context: { slot: 555 }, value } }));
          return;
        }
        res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, error: { code: -32601, message: `unexpected ${body.method}` } }));
      });
    });
    await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    const rpcUrl = `http://127.0.0.1:${port}`;
    const watchedA = address(SYSTEM_PROGRAM);
    const watchedB = address("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
    if (watchedA === undefined || watchedB === undefined) throw new Error("expected valid addresses");

    const layer = Layer.provide(solanaRpc({ urls: Redacted.make([rpcUrl]), genesis: mainnetGenesis }), outbound);

    const failedResult = await Effect.runPromise(
      Effect.result(
        Effect.provide(
          Effect.gen(function* () {
            const rpc = yield* SolanaRpc;
            return yield* rpc.simulate(Uint8Array.of(1, 2, 3), [watchedA, watchedB], "confirmed");
          }),
          layer,
        ),
      ),
    );
    expect(failedResult).toMatchObject({
      _tag: "Success",
      success: {
        slot: 555,
        err: true,
        failure: '{"InstructionError":[0,{"Custom":6001}]}',
        accounts: [],
        unitsConsumed: 4200,
      },
    });

    mode = "succeededNull";
    const malformedSuccess = await Effect.runPromise(
      Effect.result(
        Effect.provide(
          Effect.gen(function* () {
            const rpc = yield* SolanaRpc;
            return yield* rpc.simulate(Uint8Array.of(1, 2, 3), [watchedA, watchedB], "confirmed");
          }),
          layer,
        ),
      ),
    );
    expect(malformedSuccess).toMatchObject({
      _tag: "Failure",
      failure: {
        _tag: "RpcMalformed",
        method: "simulateTransaction",
        issue: "simulated account count differs from the request",
      },
    });
  });
});

describe("optional Solana RPC counts", () => {
  it('refuses negative or fractional optional counts instead of passing them to callers (spec/settlement/solanaScan.md, "Stale or partial work leaves the authoritative prefix intact")', () => {
    expect(
      blockFromRpc({
        blockhash: "11111111111111111111111111111111",
        previousBlockhash: "11111111111111111111111111111111",
        parentSlot: 5,
        blockHeight: -2.5,
        blockTime: 1_700_000_000,
      }),
    ).toEqual({ kind: "malformed", issue: "block height is not an exact integer" });
    expect(
      statusesFromRpc(
        { context: { slot: 1 }, value: [{ slot: 5, confirmations: -1.5, err: null }] },
        1,
      ),
    ).toEqual({ kind: "malformed", issue: "confirmations are not an exact integer" });
    expect(
      simulationFromRpc(
        { context: { slot: 1 }, value: { err: null, accounts: [], unitsConsumed: -4200 } },
        0,
      ),
    ).toEqual({ kind: "malformed", issue: "units consumed is not an exact integer" });
    expect(
      simulationFromRpc(
        { context: { slot: 1 }, value: { err: null, accounts: [], unitsConsumed: 4200 } },
        0,
      ).kind,
    ).toBe("decoded");
  });
});

describe("transactionFromRpc token balances", () => {
  it('refuses token balances outside the account list or repeated for one account (spec/settlement/solanaScan.md, "Stale or partial work leaves the authoritative prefix intact")', () => {
    const signatureBytes = new Uint8Array(64).fill(7);
    const wire = encodeTransaction({
      signatures: [signatureBytes],
      message: {
        version: "legacy",
        header: { requiredSignatures: 1, readonlySigned: 0, readonlyUnsigned: 1 },
        accountKeys: [SYSTEM_PROGRAM, TOKEN_PROGRAM, ASSOCIATED_TOKEN_PROGRAM],
        recentBlockhash: SYSTEM_PROGRAM as unknown as Blockhash,
        instructions: [],
      },
    });
    if (wire === undefined) throw new Error("expected an encodable transaction");
    const signature = signatureOf(signatureBytes);
    if (signature === undefined) throw new Error("expected a signature");
    const entry = (accountIndex: number, amount: string) => ({ accountIndex, mint: TOKEN_PROGRAM, owner: SYSTEM_PROGRAM, uiTokenAmount: { amount, decimals: 6 } });
    const reply = (postTokenBalances: ReadonlyArray<ReturnType<typeof entry>>) => ({
      slot: 42,
      transaction: [base64Encode(wire), "base64"],
      meta: { err: null, fee: 5000, preBalances: [1, 2, 3], postBalances: [1, 2, 3], preTokenBalances: [], postTokenBalances },
    });
    expect(transactionFromRpc(reply([entry(1, "500")]), signature).kind).toBe("decoded");
    expect(transactionFromRpc(reply([entry(1, "500"), entry(1, "500")]), signature)).toEqual({
      kind: "malformed",
      issue: "token balance index is outside the account list or repeated",
    });
    expect(transactionFromRpc(reply([entry(3, "500")]), signature)).toEqual({
      kind: "malformed",
      issue: "token balance index is outside the account list or repeated",
    });
  });
});
