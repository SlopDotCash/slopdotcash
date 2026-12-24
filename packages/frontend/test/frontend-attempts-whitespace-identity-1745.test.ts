import { describe, expect, it } from "vitest";
import { directAttempt, savedOf, solanaAttempt } from "../src/wallets/bounty/attempts.ts";

describe("a saved attempt recorded with padding", () => {
  it("treats a spaces-only identity as no identity", () => {
    expect(directAttempt({ identity: "  ", hash: " 0xabc ", candidate: " " }, "bytes", "me"))
      .toEqual({ identity: "", bytesId: "bytes", hash: "0xabc", candidate: "0xabc" });
    expect(solanaAttempt({ identity: " ", hash: "sig", candidate: "cand" }, "bytes", "me").identity).toBe("me");
    expect(savedOf({ identity: " me ", bytesId: "bytes", hash: "sig", candidate: "cand" }, "me").identity).toBe("");
  });
  it("keeps an ordinary saved attempt exactly as before", () => {
    expect(directAttempt({ identity: "me", hash: "0xabc", candidate: "cand" }, "bytes", "other"))
      .toEqual({ identity: "me", bytesId: "bytes", hash: "0xabc", candidate: "cand" });
    expect(solanaAttempt({ identity: "me", hash: "sig", candidate: "cand" }, "bytes", "other").identity).toBe("me");
    expect(savedOf({ identity: "me", bytesId: "bytes", hash: "sig", candidate: "cand" }, "other").identity).toBe("me");
  });
});
