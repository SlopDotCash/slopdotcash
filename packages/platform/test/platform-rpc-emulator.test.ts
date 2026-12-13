import { Request, Response } from "miniflare";
import { afterEach, describe, expect, it } from "vitest";
import { internet } from "../src/testing/internet.ts";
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

describe("internet fake host names", () => {
  it('answers a host named with capitals or its default port (spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority")', async () => {
    const net = internet({ hosts: { "EXAMPLE.com": async () => new Response("one"), "api.example.org:443": async () => new Response("two") } });
    const one = await net.handler(new Request("https://example.com/x"));
    expect(one.status).toBe(200);
    expect(await one.text()).toBe("one");
    const two = await net.handler(new Request("https://api.example.org/x"));
    expect(two.status).toBe(200);
    expect(await two.text()).toBe("two");
    expect(net.unexpected).toEqual([]);
  });
});
