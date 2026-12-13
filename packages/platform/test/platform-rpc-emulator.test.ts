import { afterEach, describe, expect, it } from "vitest";
import { createRpcEmulator, type RpcEmulator } from "../src/testing/emulate/rpc.ts";
import { githubFake } from "../src/testing/github.ts";

describe("createRpcEmulator eth_getCode", () => {
  let emulator: RpcEmulator | undefined;

  afterEach(async () => {
    await emulator?.stop();
    emulator = undefined;
  });

  it('returns 0x for an unseeded address and the seeded code for a seeded address (spec/frontend/provisionalVault.md, "Included deposits are received pending finality only when there is an exact deposit event")', async () => {
    emulator = await createRpcEmulator();
    const origin = emulator.origin;
    const rpc = async (method: string, params: readonly unknown[]) => {
      const res = await fetch(`${origin}/evm/base`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      return (await res.json()) as { readonly result?: unknown };
    };

    const unseeded = await rpc("eth_getCode", ["0x0000000000000000000000000000000000000001", "latest"]);
    expect(unseeded.result).toBe("0x");

    const seedRes = await fetch(`${origin}/__control/seed`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        family: "evm",
        key: "base",
        codes: { "0x00000000000000000000000000000000000000aa": "0x600060005260206000f3" },
      }),
    });
    expect(seedRes.status).toBe(200);
    const seeded = await rpc("eth_getCode", ["0x00000000000000000000000000000000000000aa", "latest"]);
    expect(seeded.result).toBe("0x600060005260206000f3");
  });
});

describe("GitHub fake GraphQL merged fields", () => {
  it('reports two fields merged under one response key with different arguments as a conflict instead of answering the first (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900022, login: "maintainer" });
    fake.world.addUser({ id: 900023, login: "contributor" });
    const ask = async (query: string) => {
      const response = await fake.fetch("https://api.github.com/graphql", {
        method: "POST",
        headers: { authorization: `Bearer ${fake.tokens.user("maintainer")}`, "content-type": "application/json" },
        body: JSON.stringify({ query }),
      });
      expect(response.status).toBe(200);
      return (await response.json()) as { readonly data?: { readonly who: { readonly login: string } | null }; readonly errors?: ReadonlyArray<{ readonly message: string }> };
    };
    const conflict = await ask('query { who: user(login: "maintainer") { login } who: user(login: "contributor") { login } }');
    expect(conflict.errors?.[0]?.message).toContain("Fields 'who' conflict");
    expect(conflict.data?.who).toBeNull();
    const merged = await ask('query { who: user(login: "maintainer") { login } who: user(login: "maintainer") { login } }');
    expect(merged.errors).toBeUndefined();
    expect(merged.data?.who?.login).toBe("maintainer");
  });
});
