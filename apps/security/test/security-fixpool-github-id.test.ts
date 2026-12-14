// spec/security/fixPools.md, "A new programme charges the 15% security fee on top while earlier 75/25 programmes keep their immutable terms"
import { assert, describe, it } from "@effect/vitest";
import { validGithubId } from "../src/fixPools/types.ts";

describe("validGithubId", () => {
  it('bounds a fix-pool GitHub id to the safe integers githubNumber keeps (spec/security/fixPools.md, "A new programme charges the 15% security fee on top while earlier 75/25 programmes keep their immutable terms")', () => {
    assert.strictEqual(validGithubId("1"), true);
    assert.strictEqual(validGithubId("9007199254740991"), true);
    assert.strictEqual(validGithubId("9".repeat(16)), false);
    assert.strictEqual(validGithubId("9".repeat(17)), false);
    assert.strictEqual(validGithubId("9".repeat(100)), false);
    assert.strictEqual(validGithubId("0"), false);
    assert.strictEqual(validGithubId("0123"), false);
  });
});
