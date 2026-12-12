// spec/security/fixPools.md, "A new programme charges the 15% security fee on top while earlier 75/25 programmes keep their immutable terms"
import { assert, describe, it } from "@effect/vitest";
import { validGithubId } from "../src/fixPools/types.ts";

describe("validGithubId", () => {
  it('bounds a fix-pool GitHub id to the same twenty digits as the other security GitHub id readers (spec/security/fixPools.md, "A new programme charges the 15% security fee on top while earlier 75/25 programmes keep their immutable terms")', () => {
    assert.strictEqual(validGithubId("1"), true);
    assert.strictEqual(validGithubId("9".repeat(20)), true);
    assert.strictEqual(validGithubId("9".repeat(21)), false);
    assert.strictEqual(validGithubId("9".repeat(100)), false);
    assert.strictEqual(validGithubId("0"), false);
    assert.strictEqual(validGithubId("0123"), false);
  });
});
