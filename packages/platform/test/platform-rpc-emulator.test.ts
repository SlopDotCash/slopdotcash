import { Request } from "miniflare";
import { afterEach, describe, expect, it } from "vitest";
import { cloudflareApi } from "../src/testing/cloudflare.ts";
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

describe("cloudflareApi D1 migrations", () => {
  it('refuses recording the same migration twice and lists it once (spec/operations/release.md, "Workers publish before the static site, each only when its own release variable is enabled")', async () => {
    const api = cloudflareApi();
    const query = (sql: string) => api.handler(new Request("https://api.cloudflare.com/client/v4/accounts/account-test/d1/database/db1/query", {
      method: "POST",
      headers: { authorization: "Bearer token-test", "content-type": "application/json" },
      body: JSON.stringify({ sql }),
    }));
    const insert = "INSERT INTO d1_migrations (name) VALUES ('0001_a.sql')";
    expect((await query(insert)).status).toBe(200);
    const again = await query(insert);
    expect(again.status).toBe(400);
    expect(((await again.json()) as { readonly success: boolean }).success).toBe(false);
    const listed = await query("SELECT name FROM d1_migrations");
    const answer = (await listed.json()) as { readonly result: ReadonlyArray<{ readonly results: ReadonlyArray<{ readonly name: string }> }> };
    expect(answer.result[0]?.results.map((row) => row.name)).toEqual(["0001_a.sql"]);
  });
});
