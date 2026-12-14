// spec/slopbot/readyLabel.md, "The pilot workflow merges only on Slop's own repository when switched on, into the registered integration branch, and never touches `.github/`"
import { expect, test } from "vitest";
import { mergeabilityProblem, parseLabelEventTime } from "../src/ready/autoMergeRules.ts";

test('a ready label spelled in another case still marks the pull request ready (spec/slopbot/readyLabel.md, "The pilot workflow merges only on Slop\'s own repository when switched on, into the registered integration branch, and never touches `.github/`")', () => {
  const pull = { number: 1, state: "open", merged: false, draft: false, mergeable: true, mergeableState: "clean", headSha: "a".repeat(40), baseRef: "develop", baseRepositoryId: 1319812413, authorId: 7, changedFiles: 1, labels: ["Slopbot:Ready"] };
  expect(mergeabilityProblem(pull)).toBeNull();
  expect(mergeabilityProblem({ ...pull, labels: ["other"] })).toBe("it does not carry slopbot:ready");
  const events = [{ event: "labeled", created_at: "2026-12-01T00:00:00Z", label: { name: "SLOPbot:ready" }, actor: { id: 340374191, login: "SlopDotCash[bot]", type: "Bot" } }];
  expect(parseLabelEventTime(events).ok).toBe(true);
});
