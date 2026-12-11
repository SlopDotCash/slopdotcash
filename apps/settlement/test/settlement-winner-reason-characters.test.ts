// spec/settlement/signer.md, "An operator reconciles an externally recovered binding winner only through an audited request that cannot choose the outcome"
import { assert, describe, it } from "@effect/vitest";
import { reasonAccepted } from "../src/operator/reconcileBinding.vibe";
import { reasonLength } from "../src/signer/winner.vibe";

describe("winner reconcile reason length", () => {
  it("counts reason characters, not UTF-16 code units", () => {
    assert.strictEqual(reasonLength("🏆".repeat(300)), 300);
    assert.strictEqual(reasonLength(`  ${"🏆".repeat(250)}  `), 250);
    assert.strictEqual(reasonLength("🏆".repeat(8)), 8);
    assert.strictEqual(reasonLength("x".repeat(500)), 500);
  });

  it("still refuses a reason outside 8 to 500 characters", () => {
    assert.strictEqual(reasonLength("x".repeat(501)), 501);
    assert.strictEqual(reasonAccepted("🏆".repeat(300)), true);
    assert.strictEqual(reasonAccepted(`  ${"🏆".repeat(250)}  `), true);
    assert.strictEqual(reasonAccepted("🏆".repeat(8)), true);
    assert.strictEqual(reasonAccepted("x".repeat(500)), true);
    assert.strictEqual(reasonAccepted("x".repeat(501)), false);
    assert.strictEqual(reasonAccepted("🏆".repeat(7)), false);
  });

  it("refuses a padded reason whose raw length exceeds 500 characters", () => {
    const padded = `${"x".repeat(300)}${" ".repeat(300)}`;
    assert.strictEqual(reasonAccepted(padded), false);
    assert.strictEqual(reasonLength(padded), 600);
  });
});
