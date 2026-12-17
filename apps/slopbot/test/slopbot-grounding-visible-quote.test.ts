// spec/slopbot/closure.md, "Grounding and the duplicate relation are checked by the service, never taken from the model"
import { assert, describe, it } from "@effect/vitest";
import { substantive } from "../src/review/grounding.ts";

describe("substantive", () => {
  it("a quote of invisible characters is not substantive, and an astral character counts once", () => {
    assert.strictEqual(substantive("\u200b".repeat(8)), false);
    assert.strictEqual(substantive("\u{1F600}".repeat(4)), false);
    assert.strictEqual(substantive("\u{1F600}".repeat(8)), true);
    assert.strictEqual(substantive("a real quote"), true);
    assert.strictEqual(substantive("short"), false);
  });
});
