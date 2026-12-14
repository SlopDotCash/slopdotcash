// spec/slopbot/readyLabel.md, "The pilot workflow merges only on Slop's own repository when switched on, into the registered integration branch, and never touches `.github/`"
import { expect, test } from "vitest";
import { parseRegisteredIntegrationBranch } from "../src/ready/autoMergeRules.ts";

test('a registered integration branch declaration naming the repository in another case is read (spec/slopbot/readyLabel.md, "The pilot workflow merges only on Slop\'s own repository when switched on, into the registered integration branch, and never touches `.github/`")', () => {
  const declared = { repository: { fullName: "slopdotcash/slopdotcash", id: "1319812413", integrationBranch: "develop" } };
  const data = { encoding: "base64", content: Buffer.from(JSON.stringify(declared), "utf8").toString("base64") };
  expect(parseRegisteredIntegrationBranch(data, "SlopDotCash/slopdotcash", "develop")).toEqual({ ok: true, value: true });
  expect(parseRegisteredIntegrationBranch(data, "SlopDotCash/other", "develop")).toEqual({ ok: true, value: false });
});
