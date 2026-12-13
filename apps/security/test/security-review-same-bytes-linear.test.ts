// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { assert, describe, it } from "vitest";
import { inspectRepository } from "../src/scanner/inspect/inspection.ts";
import { planReview } from "../src/scanner/review/batches.ts";

const utf8 = (text: string) => new TextEncoder().encode(text);

describe('planReview same-bytes aliases (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("collects every byte-identical alias once, in inventory order, beside the reviewed item", () => {
    const identical = Array.from({ length: 5000 }, (_, index) => ({
      path: `f${String(index).padStart(5, "0")}.txt`,
      bytes: utf8("same bytes\n"),
    }));
    const inspection = inspectRepository({
      files: [...identical, { path: "z-distinct.txt", bytes: utf8("different bytes\n") }],
    });
    const plan = planReview(inspection);
    if (plan.mode !== "batched") assert.fail("expected batched review plan");
    assert.strictEqual(plan.batches.length, 1);
    assert.deepStrictEqual(plan.sameBytesOutsideBatches, []);
    const batch = JSON.parse(plan.batches[0]?.evidence ?? "{}") as {
      items: Array<{ id: string }>;
      sameBytesAs?: Record<string, string[]>;
    };
    assert.deepStrictEqual(
      batch.items.map((item) => item.id),
      ["f00000.txt", "z-distinct.txt"],
    );
    const aliases = batch.sameBytesAs?.["f00000.txt"] ?? [];
    assert.strictEqual(aliases.length, 4999);
    assert.strictEqual(aliases[0], "f00001.txt");
    assert.strictEqual(aliases[aliases.length - 1], "f04999.txt");
    assert.strictEqual(new Set(aliases).size, aliases.length);
  });
});
