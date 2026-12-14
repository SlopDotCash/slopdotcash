import { describe, expect, it } from "vitest";
import { Request, Response } from "miniflare";
import { internet } from "../src/testing/internet.ts";

describe("internet fake authority matching", () => {
  it('answers only the exact faked authority, so a downgraded scheme or a lookalike RPC host is recorded as unexpected (spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority")', async () => {
    const ok = () => new Response("ok", { status: 200 });
    const net = internet({
      github: ok,
      providers: ok,
      quotes: ok,
      hosts: { "api.cloudflare.com": ok },
      rpc: {
        "https://rpc.base.test": ok,
        "https://rpc.example/v2/KEY": ok,
        "https://rpc.example/helius?api-key=KEY": ok,
        "http://127.0.0.1:854": ok,
      },
    });
    const answered = [
      "https://api.github.com/zen",
      "https://api.orbio.so/v1",
      "https://api.jup.ag/quote",
      "https://api.cloudflare.com/client",
      "https://rpc.base.test/",
      "https://rpc.base.test/any/path?x=1",
      "https://rpc.example/v2/KEY",
      "https://rpc.example/v2/KEY?x=1",
      "https://rpc.example/v2/KEY/sub",
      "https://rpc.example/helius?api-key=KEY",
      "https://rpc.example/helius?api-key=KEY&commitment=finalized",
      "http://127.0.0.1:854/",
    ];
    const refused = [
      "http://api.github.com/zen",
      "ws://api.github.com/zen",
      "http://api.orbio.so/v1",
      "http://api.jup.ag/quote",
      "http://api.cloudflare.com/client",
      "https://rpc.base.test.evil.com/",
      "https://rpc.base.test:8443/",
      "http://rpc.base.test/",
      "https://rpc.example/v2/KEYevil",
      "https://rpc.example/helius?api-key=KEYevil",
      "http://127.0.0.1:8545/",
      "https://unknown.example/collect",
    ];
    for (const url of answered) expect((await net.handler(new Request(url))).status, url).toBe(200);
    for (const url of refused) expect((await net.handler(new Request(url))).status, url).toBe(599);
    expect(net.unexpected.map((request) => request.url)).toEqual(refused);
  });
});
