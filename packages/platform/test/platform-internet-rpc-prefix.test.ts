// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { Request, Response } from "miniflare";
import { describe, expect, it } from "vitest";
import { internet } from "../src/testing/internet.ts";

describe("internet RPC prefixes", () => {
  it('answers only the authority and path a prefix names (spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority")', async () => {
    const net = internet({
      rpc: {
        "https://rpc.example.test": () => new Response("origin"),
        "https://keyed.example.test/v2/key": () => new Response("keyed"),
      },
    });
    const status = async (url: string) => (await net.handler(new Request(url, { method: "POST" }))).status;
    expect(await status("https://rpc.example.test/")).toBe(200);
    expect(await status("https://rpc.example.test/v2")).toBe(200);
    expect(await status("https://rpc.example.test.evil.test/")).toBe(599);
    expect(await status("https://rpc.example.test:8443/")).toBe(599);
    expect(await status("https://keyed.example.test/v2/key")).toBe(200);
    expect(await status("https://keyed.example.test/v2/key/extra")).toBe(200);
    expect(await status("https://keyed.example.test/v2/keyextra")).toBe(599);
    expect(net.unexpected.map((seen) => seen.host)).toEqual(["rpc.example.test.evil.test", "rpc.example.test:8443", "keyed.example.test"]);
  });
});
