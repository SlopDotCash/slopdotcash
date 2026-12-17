import { describe, expect, it } from "vitest";
import { directAttempt } from "../src/wallets/bounty/attempts.ts";
describe("blank attempt identity", () => {
  it("a whitespace-only saved identity names no account", () => {
    expect(directAttempt({ identity: " ", candidate: "cand", hash: "hash" }, "bytes", "fallback")).toEqual({ identity: "", bytesId: "bytes", hash: "hash", candidate: "cand" });
    expect(directAttempt({ identity: "acct", candidate: "cand", hash: "hash" }, "bytes", "fallback").identity).toBe("acct");
  });
});
