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

describe("GitHub fake commit time bounds", () => {
  it('reads a since bound with a UTC offset as the instant it names, not as a string to sort against (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900013, login: "maintainer" });
    fake.world.addRepo({ id: 4013, owner: "maintainer", name: "app", createdAt: "2025-12-31T00:00:00.000Z" });
    fake.world.addCommit("maintainer/app", { message: "timed", author: "maintainer", date: "2026-01-01T01:00:00.000Z", files: { "timed.txt": "timed" } });
    const headers = { authorization: `Bearer ${fake.tokens.user("maintainer")}` };
    const messages = async (query: string) => {
      const answer = await fake.fetch(`https://api.github.com/repos/maintainer/app/commits?${query}`, { headers });
      expect(answer.status).toBe(200);
      return ((await answer.json()) as ReadonlyArray<{ readonly commit: { readonly message: string } }>).map((entry) => entry.commit.message);
    };
    expect(await messages(`since=${encodeURIComponent("2026-01-01T02:00:00+02:00")}`)).toEqual(["timed"]);
    expect(await messages(`until=${encodeURIComponent("2026-01-01T02:30:00+02:00")}`)).toEqual(["Initial commit"]);
    expect(await messages("since=garbage")).toEqual([]);
  });

  it("sorts issues by the instant their timestamps name, and a comment edited after a since bound is read", async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900015, login: "maintainer" });
    fake.world.addRepo({ id: 4014, owner: "maintainer", name: "app", createdAt: "2025-12-31T00:00:00.000Z" });
    const early = fake.world.addIssue({ repo: "maintainer/app", author: "maintainer", title: "early", createdAt: "2026-01-01T02:00:00+02:00" });
    fake.world.addIssue({ repo: "maintainer/app", author: "maintainer", title: "later", createdAt: "2026-01-01T01:00:00.000Z" });
    fake.world.addComment("maintainer/app", early, { author: "maintainer", body: "edited", createdAt: "2026-01-01T00:00:00.000Z" });
    const comment = fake.world.item("maintainer/app", early).comments[0];
    if (comment) comment.updatedAt = "2026-01-01T02:00:00.000Z";
    const headers = { authorization: `Bearer ${fake.tokens.user("maintainer")}` };
    const read = async (path: string) => {
      const answer = await fake.fetch(`https://api.github.com/repos/maintainer/app/${path}`, { headers });
      expect(answer.status).toBe(200);
      return (await answer.json()) as ReadonlyArray<{ readonly title?: string; readonly body?: string }>;
    };
    expect((await read("issues?state=all&sort=created&direction=asc")).map((entry) => entry.title)).toEqual(["early", "later"]);
    expect((await read(`issues/${early}/comments?since=${encodeURIComponent("2026-01-01T01:00:00.000Z")}`)).map((entry) => entry.body)).toEqual(["edited"]);
    expect(await read("issues?state=all&since=garbage")).toEqual([]);
    expect(await read(`issues/${early}/comments?since=garbage`)).toEqual([]);
  });
});
