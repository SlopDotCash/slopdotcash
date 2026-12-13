import { Effect, Layer, Redacted } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { EvmRpc, evmRpc } from "../src/chain/evm.vibe";
import { outbound } from "../src/http.vibe";
import { createRpcEmulator, type RpcEmulator } from "../src/testing/emulate/rpc.ts";
import { githubFake } from "../src/testing/github.ts";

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

describe("GitHub fake GraphQL connection page size", () => {
  it('refuses a fractional first instead of returning a short page that still claims a next page (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900015, login: "maintainer" });
    fake.world.addUser({ id: 900016, login: "contributor" });
    fake.world.addRepo({ id: 4002, owner: "maintainer", name: "app", defaultBranch: "develop" });
    fake.world.addPull({ repo: "maintainer/app", number: 2, author: "contributor" });
    fake.world.addPull({ repo: "maintainer/app", number: 3, author: "contributor" });
    const ask = async (query: string) => {
      const response = await fake.fetch("https://api.github.com/graphql", {
        method: "POST",
        headers: { authorization: `Bearer ${fake.tokens.user("maintainer")}`, "content-type": "application/json" },
        body: JSON.stringify({ query }),
      });
      expect(response.status).toBe(200);
      return (await response.json()) as { readonly data?: { readonly repository: { readonly pullRequests: { readonly nodes: ReadonlyArray<{ readonly number: number }> } | null } }; readonly errors?: ReadonlyArray<{ readonly message: string }> };
    };
    const fractional = await ask('query { repository(owner: "maintainer", name: "app") { pullRequests(first: 1.5) { nodes { number } } } }');
    expect(fractional.errors?.[0]?.message).toContain("not a whole number");
    expect(fractional.data?.repository.pullRequests).toBeNull();
    const fractionalLast = await ask('query { repository(owner: "maintainer", name: "app") { pullRequests(first: 1, last: 1.5) { nodes { number } } } }');
    expect(fractionalLast.errors?.[0]?.message).toContain("not a whole number");
    expect(fractionalLast.data?.repository.pullRequests).toBeNull();
    const whole = await ask('query { repository(owner: "maintainer", name: "app") { pullRequests(first: 1) { nodes { number } } } }');
    expect(whole.errors).toBeUndefined();
    expect(whole.data?.repository.pullRequests?.nodes).toHaveLength(1);
  });
});
