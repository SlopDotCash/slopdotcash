// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateModels } from "../src/release/record/agg.ts";

describe("record model aggregation", () => {
  it("counts a padded unavailable model as no exact model, not as a model row (spec/operations/recordPublication.md, \"Every release rebuilds /data/record.json\")", () => {
    const result = aggregateModels({
      attributions: [
        { provider: " OpenAI ", model: " Unavailable ", actor: { id: "1" } },
        { provider: "openai", model: "gpt-x", actor: { id: "2" } },
      ],
    });
    expect(result.totals.declarations).toBe(1);
    expect(result.totals.declarationsWithoutExactModel).toBe(1);
    expect(result.totals.distinctModels).toBe(1);
  });
});
