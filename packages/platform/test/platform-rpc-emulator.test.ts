import { afterEach, describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";
import { createRpcEmulator, type RpcEmulator } from "../src/testing/emulate/rpc.ts";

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

describe("GitHub fake GraphQL string escapes", () => {
  it('reports an invalid escape in a query string as a parse error instead of throwing (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900014, login: "maintainer" });
    const ask = async (query: string) => {
      const response = await fake.fetch("https://api.github.com/graphql", {
        method: "POST",
        headers: { authorization: `Bearer ${fake.tokens.user("maintainer")}`, "content-type": "application/json" },
        body: JSON.stringify({ query }),
      });
      expect(response.status).toBe(200);
      return (await response.json()) as { readonly errors?: ReadonlyArray<{ readonly message: string }> };
    };
    const invalid = await ask('query { user(login: "\\x") { login } }');
    expect(invalid.errors?.[0]?.message).toContain("Parse error");
    const shortUnicode = await ask('query { user(login: "\\u12") { login } }');
    expect(shortUnicode.errors?.[0]?.message).toContain("Parse error");
    const escaped = await ask('query { user(login: "a\\"b") { login } }');
    expect(escaped.errors?.[0]?.message).toContain("Could not resolve to a User");
    const block = await ask('query { user(login: """a\\"""b""") { login } }');
    expect(block.errors?.[0]?.message).toContain("login of 'a\"\"\"b'");
  });
});
