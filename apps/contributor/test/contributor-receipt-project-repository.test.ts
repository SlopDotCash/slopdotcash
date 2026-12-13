import { Schema } from "effect";
import { expect, it } from "vitest";
import { ProjectId, RepositoryId } from "../src/client/receipts/receipt.schema.ts";

it('reads a receipt naming its project and repository in registry shape (spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key")', () => {
  for (const projectId of ["eliza", "slopdotcash", "a", "test-proj-2"]) {
    expect(Schema.is(ProjectId)(projectId)).toBe(true);
  }
  for (const repositoryId of ["elizaOS/eliza", "SlopDotCash/slopdotcash", "a/.github", "a-b/c.d_e-f"]) {
    expect(Schema.is(RepositoryId)(repositoryId)).toBe(true);
  }
});

it('refuses a receipt naming no project or repository (spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key")', () => {
  for (const projectId of ["", "   ", "Eliza", "-eliza", "eliza-", "eliza_os", "a".repeat(44)]) {
    expect(Schema.is(ProjectId)(projectId)).toBe(false);
  }
  for (const repositoryId of ["", "eliza", "../..", "-/-", "a/..", "-a/b", "a--b/c", "a/b/c", `${"a".repeat(40)}/b`, `a/${"b".repeat(101)}`]) {
    expect(Schema.is(RepositoryId)(repositoryId)).toBe(false);
  }
});
