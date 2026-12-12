// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateModels } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

describe("Release record model declarations", () => {
  it(`counts a declaration naming no exact model as without one, not as a distinct model (${citation})`, () => {
    const attributions = [
      { provider: "meta", model: "muse-spark", actor: { id: "1" }, artifactId: "pr1" },
      { provider: "", model: "", actor: { id: "2" }, artifactId: "pr2" },
      { provider: "openai", actor: { id: "3" }, artifactId: "pr3" },
      { provider: "openai", model: "openai/", actor: { id: "4" }, artifactId: "pr4" },
      { provider: "openai", model: "openai/unavailable", actor: { id: "5" }, artifactId: "pr5" },
    ];
    const result = aggregateModels({
      attributions,
      ledger: attributions.map((a) => ({
        category: "merged-pull-request",
        source: { id: a.artifactId },
        actor: a.actor,
      })),
    });
    expect(result.totals).toMatchObject({
      declarations: 1,
      declarationsWithoutExactModel: 4,
      distinctModels: 1,
      mergedPullRequests: 5,
      mergedPullRequestsWithModel: 1,
    });
    expect(result.top.map((row) => row.key)).toEqual(["meta/muse-spark"]);
  });

  it(`still counts a declaration naming an exact model through a provider alias (${citation})`, () => {
    const result = aggregateModels({
      attributions: [
        { provider: "openai-codex", model: "openai/gpt-5-2", actor: { id: "1" }, artifactId: "pr1" },
      ],
      ledger: [
        { category: "merged-pull-request", source: { id: "pr1" }, actor: { id: "1" } },
      ],
    });
    expect(result.totals).toMatchObject({
      declarations: 1,
      declarationsWithoutExactModel: 0,
      distinctModels: 1,
      mergedPullRequestsWithModel: 1,
    });
    expect(result.top.map((row) => row.key)).toEqual(["openai/gpt-5.2"]);
  });

  it(`reads a known-provider prefix in the model spelling as naming that provider (${citation})`, () => {
    const attributions = [
      { provider: "openai", model: "xai/unavailable", actor: { id: "1" }, artifactId: "pr1" },
      { provider: "openai", model: "/gpt-5-2", actor: { id: "2" }, artifactId: "pr2" },
      { provider: "openai", model: "openai", actor: { id: "3" }, artifactId: "pr3" },
      { provider: "", model: "openai/gpt-5-2", actor: { id: "4" }, artifactId: "pr4" },
    ];
    const result = aggregateModels({
      attributions,
      ledger: attributions.map((a) => ({
        category: "merged-pull-request",
        source: { id: a.artifactId },
        actor: a.actor,
      })),
    });
    expect(result.totals).toMatchObject({
      declarations: 1,
      declarationsWithoutExactModel: 3,
      distinctModels: 1,
      mergedPullRequestsWithModel: 1,
    });
    expect(result.top.map((row) => row.key)).toEqual(["openai/gpt-5.2"]);
  });
});
