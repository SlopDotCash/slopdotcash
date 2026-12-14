// spec/backend/projects.md, "A current repository administrator moves the integration branch with a committed declaration"
import { expect, test } from "vitest";
import { declarationMatches } from "../src/projects/owner/integrationBranch.vibe";

test('an authority declaration naming the repository in another case still matches (spec/backend/projects.md, "A current repository administrator moves the integration branch with a committed declaration")', () => {
  const current = { id: "p1", terms: { revision: "r1" }, authority: { repositoryId: "42" }, steward: { github: { actorId: "7", nodeId: "U_7" } } };
  const declaration = { kind: "slop-project-authority", schemaVersion: "1", projectId: "p1", policyRevision: "r1", repository: { fullName: "Owner/Repo", id: "42", integrationBranch: "develop" }, steward: { actorId: "7", nodeId: "U_7" } };
  expect(declarationMatches(declaration, current, "owner/repo", "develop")).toBe(true);
  expect(declarationMatches(declaration, current, "owner/other", "develop")).toBe(false);
});
