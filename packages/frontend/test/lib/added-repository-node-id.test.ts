// spec/backend/projects.md, appended repository identity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AddedRepository } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(AddedRepository);
const base = { id: "owner/repo", displayName: "owner/repo", githubUrl: "https://github.com/owner/repo", description: "A repository description", integrationBranch: "main", githubId: "123" };
const withNodeId = (nodeId: string) => ({ ...base, nodeId });

it("reads an added repository whose node id is a GitHub node id", () => {
  for (const nodeId of ["R_kgDOAbc123", "MDQ6VXNlcjE=", "a".repeat(100)]) expect(Result.isSuccess(decode(withNodeId(nodeId)))).toBe(true);
});

it("refuses an added repository whose node id is not a GitHub node id", () => {
  for (const nodeId of ["", "a".repeat(101), "has space", "slash/id", "dot.id"]) expect(Result.isSuccess(decode(withNodeId(nodeId)))).toBe(false);
});
