import { Effect, Layer, Redacted } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { EvmRpc, evmRpc } from "../src/chain/evm.vibe";
import { outbound } from "../src/http.vibe";
import { createRpcEmulator, type RpcEmulator } from "../src/testing/emulate/rpc.ts";
import { kyberswap } from "../src/testing/quotes/kyberswap.ts";

describe("RPC emulator eth_getBlockByNumber", () => {
  let emulator: RpcEmulator | undefined;

  afterEach(async () => {
    await emulator?.stop();
    emulator = undefined;
  });

  it('answers the block asked for, and null past the head, so the platform EVM client reads an older block by number (spec/fees/submissionFeeSends.md, "A signed send is recorded before broadcast and one send per network is in flight")', async () => {
    emulator = await createRpcEmulator();
    const layer = Layer.provide(evmRpc({ urls: Redacted.make([`${emulator.origin}/evm/base`]), chainId: 8453n }), outbound);
    const read = await Effect.runPromise(Effect.result(Effect.provide(Effect.gen(function* () {
      const rpc = yield* EvmRpc;
      const head = yield* rpc.head("latest");
      const older = yield* rpc.blockByNumber(head.number - 1n);
      const ahead = yield* rpc.blockByNumber(head.number + 1n);
      return { head, older, ahead };
    }), layer)));
    if (read._tag !== "Success") throw new Error(JSON.stringify(read));
    const { head, older, ahead } = read.success;
    expect(head.number).toBe(0x1000n);
    expect(older?.number).toBe(0xfffn);
    expect(older?.hash).toBe(head.parentHash);
    expect(older?.hash).not.toBe(head.hash);
    expect(ahead).toBeUndefined();

    const padded = await fetch(`${emulator.origin}/evm/base`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "eth_getBlockByNumber", params: ["0x0fff", false] }),
    });
    expect(((await padded.json()) as { readonly error?: { readonly code: number } }).error?.code).toBe(-32602);
  });

  it('refuses a request whose hydrated-transactions flag is missing or not a boolean, and answers false and true alike (spec/fees/submissionFeeSends.md, "A signed send is recorded before broadcast and one send per network is in flight")', async () => {
    emulator = await createRpcEmulator();
    const origin = emulator.origin;
    const read = async (params: readonly unknown[]) => {
      const res = await fetch(`${origin}/evm/base`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "eth_getBlockByNumber", params }),
      });
      return (await res.json()) as { readonly result?: { readonly number: string; readonly transactions: readonly unknown[] } | null; readonly error?: { readonly code: number } };
    };
    for (const params of [["0xfff"], ["0xfff", "false"], ["0xfff", 0], ["0xfff", null], ["latest", {}]]) {
      expect({ params, answer: await read(params) }).toMatchObject({ params, answer: { error: { code: -32602 } } });
    }
    const brief = await read(["0xfff", false]);
    const hydrated = await read(["0xfff", true]);
    expect(brief.result).toMatchObject({ number: "0xfff", transactions: [] });
    expect(hydrated.result).toEqual(brief.result);
  });
});

describe("KyberSwap fake route build sender and deadline", () => {
  it('refuses a build whose sender is not an address or whose deadline is not a unix timestamp, and builds a well-formed one (spec/fees/conversion.md, "Story: Sign only a reserved, inspected, same-wallet send")', async () => {
    const tokenIn = "0x1111111111111111111111111111111111111111" as const;
    const tokenOut = "0x2222222222222222222222222222222222222222" as const;
    const fake = kyberswap();
    fake.script.route({ tokenIn, tokenOut, amountOut: 1000n, routerAddress: "0x3333333333333333333333333333333333333333" });
    const routes = fake.answer("GET", "/base/api/v1/routes", new URL(`https://aggregator-api.kyberswap.com/base/api/v1/routes?tokenIn=${tokenIn}&tokenOut=${tokenOut}&amountIn=100`), undefined);
    expect(routes.response.status).toBe(200);
    const routed = (await routes.response.json()) as { readonly data: { readonly routeSummary: { readonly routeID: string; readonly checksum: string } } };
    const build = (overrides: Record<string, unknown>) =>
      fake.answer("POST", "/base/api/v1/route/build", new URL("https://aggregator-api.kyberswap.com/base/api/v1/route/build"), {
        routeSummary: routed.data.routeSummary,
        sender: "0x4444444444444444444444444444444444444444",
        recipient: "0x5555555555555555555555555555555555555555",
        slippageTolerance: 50,
        deadline: 1893456000,
        source: "test",
        ...overrides,
      }).response.status;
    expect(build({ sender: "not-an-address" })).toBe(400);
    expect(build({ deadline: 1.5 })).toBe(400);
    expect(build({ deadline: 0 })).toBe(400);
    expect(build({})).toBe(200);
  });
});
