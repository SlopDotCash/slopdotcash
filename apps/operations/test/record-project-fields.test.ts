// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"; spec/backend/listing.md, "Funding never decides placement and placement never establishes funding"
import { expect, it } from "vitest";
import { aggregateProject } from "../src/release/record/agg.ts";

it('A public record row leaves out the legacy funding fields (spec/backend/listing.md, "Funding never decides placement and placement never establishes funding")', () => {
  const row = aggregateProject({
    id: "slopdotcash",
    name: "Slop",
    status: "active",
    reward: { kind: "monthly-pool", monthlyCapDisplay: "$1,000", chain: "base", paymentMode: "disabled", fundingState: "pledged", committedMinor: "0", feeBasisPoints: 200 },
    authority: { state: "verified" },
    links: { repository: "https://github.com/SlopDotCash/slopdotcash" },
  });
  expect(row).toEqual({
    id: "slopdotcash",
    name: "Slop",
    status: "active",
    kind: "monthly-pool",
    capDisplay: "$1,000",
    chain: "base",
    feeBasisPoints: 200,
    authority: "verified",
    repository: "https://github.com/SlopDotCash/slopdotcash",
    prize: null,
  });
});
