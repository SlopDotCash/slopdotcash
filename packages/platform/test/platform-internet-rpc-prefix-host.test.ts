import { describe, expect, it } from "vitest";
import { internet } from "../src/testing/internet.ts";
describe("internet rpc prefix", () => {
  it("an rpc prefix does not answer a lookalike host", async () => {
    const fake = internet({ rpc: { "https://rpc.example.com": async () => new Response("rpc", { status: 200 }) } });
    const lookalike = await fake.handler(new Request("https://rpc.example.com.evil.test/"));
    expect(lookalike.status).toBe(599);
    const real = await fake.handler(new Request("https://rpc.example.com/v1"));
    expect(real.status).toBe(200);
    expect(fake.unexpected.map((seen) => seen.host)).toEqual(["rpc.example.com.evil.test"]);
  });
});
