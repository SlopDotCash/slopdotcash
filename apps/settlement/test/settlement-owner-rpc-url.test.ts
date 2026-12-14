// spec/settlement/ownerTransactions.md, "A request is reviewed against current authority and becomes a fixed plan"
import { describe, expect, it } from "vitest";
import { httpsUrl } from "../src/owner/networks.vibe";

const citation = 'spec/settlement/ownerTransactions.md, "A request is reviewed against current authority and becomes a fixed plan"';

describe("httpsUrl", () => {
  it(`reads a payment RPC https address (${citation})`, () => {
    expect(httpsUrl("https://rpc.example/path?key=1")).toBe("https://rpc.example/path?key=1");
    expect(httpsUrl("https://rpc.example:8443/rpc")).toBe("https://rpc.example:8443/rpc");
  });

  it(`an address that is not a URL names no RPC endpoint (${citation})`, () => {
    expect(httpsUrl("https://[::1")).toBeUndefined();
    expect(httpsUrl("https://rpc.example:99999/rpc")).toBeUndefined();
    expect(httpsUrl("https://rpc.example:abc/rpc")).toBeUndefined();
    expect(httpsUrl("https://?api")).toBeUndefined();
    expect(httpsUrl("http://rpc.example/rpc")).toBeUndefined();
  });
});
