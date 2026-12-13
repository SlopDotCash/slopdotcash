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

describe("GitHub fake symlink blob", () => {
  it('reads a symlink target back through the git blob route by the sha the contents route reported (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900012, login: "maintainer" });
    fake.world.addRepo({ id: 4012, owner: "maintainer", name: "app", files: { "target.txt": "hi" }, symlinks: { link: "target.txt" } });
    const headers = { authorization: `Bearer ${fake.tokens.user("maintainer")}` };
    const contents = await fake.fetch("https://api.github.com/repos/maintainer/app/contents/link", { headers });
    expect(contents.status).toBe(200);
    const { sha } = (await contents.json()) as { readonly sha: string };
    const blob = await fake.fetch(`https://api.github.com/repos/maintainer/app/git/blobs/${sha}`, { headers });
    expect(blob.status).toBe(200);
    expect(await blob.json()).toMatchObject({ sha, size: 10, encoding: "base64", content: Buffer.from("target.txt").toString("base64") });
  });
});
