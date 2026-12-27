// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateModels } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

describe("model attribution aggregate", () => {
  it(`counts a named provider and model as one declaration (${citation})`, () => {
    const r = aggregateModels({
      attributions: [{ provider: "Meta", model: "Muse Spark", actor: { id: "a1" } }],
      ledger: [],
    });
    expect(r.totals.declarations).toBe(1);
    expect(r.totals.declarationsWithoutExactModel).toBe(0);
    expect(r.totals.distinctModels).toBe(1);
  });

  it(`counts a blank or unavailable model as no exact model, not a declaration (${citation})`, () => {
    const r = aggregateModels({
      attributions: [
        {},
        { provider: "meta", model: "  " },
        { provider: "  ", model: "muse-spark" },
        { provider: "meta", model: " unavailable " },
        { provider: "meta", model: "meta/" },
      ],
      ledger: [],
    });
    expect(r.totals.declarations).toBe(0);
    expect(r.totals.declarationsWithoutExactModel).toBe(5);
    expect(r.totals.distinctModels).toBe(0);
    expect(r.top).toEqual([]);
  });
});
