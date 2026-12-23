// spec/contributor/agentKey.md, "An agent key that fails never falls back to the session cookie, and the refusal says where to get one"
import { describe, expect, it } from "vitest";
import { authenticationRequired } from "../src/mcp/protocol.ts";
const refusal = (at: string) =>
  `Authentication required: send a personal agent key as Authorization: Bearer <key>. Create one under Settings, Agent access at ${at}.`;
describe("origin recorded padded or with a trailing slash", () => {
  it("still points at the agent-access page", () => {
    expect(authenticationRequired("https://slop.cash/")).toBe(refusal("https://slop.cash/account#agent-access"));
    expect(authenticationRequired(" https://slop.cash/// ")).toBe(refusal("https://slop.cash/account#agent-access"));
    expect(authenticationRequired("https://example.com/slop/")).toBe(refusal("https://example.com/slop/account#agent-access"));
  });
  it("still reads an ordinary origin exactly as before", () => {
    expect(authenticationRequired("https://slop.cash")).toBe(refusal("https://slop.cash/account#agent-access"));
    expect(authenticationRequired("https://example.com/slop")).toBe(refusal("https://example.com/slop/account#agent-access"));
  });
});
