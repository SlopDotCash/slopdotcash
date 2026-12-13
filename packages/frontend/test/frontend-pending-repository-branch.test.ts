import { expect, it } from "vitest";
import { pendingRepositories } from "../src/screens/setup/update/revision.ts";

const pendingWithBranch = (integrationBranch: string) =>
  JSON.stringify([
    {
      entry: {
        id: "octo-org/engine-docs",
        displayName: "octo-org/engine-docs",
        githubUrl: "https://github.com/octo-org/engine-docs",
        description: "Documentation for the engine project.",
        integrationBranch,
        githubId: "4242",
        nodeId: "R_kgDOdocs",
      },
      ownDescription: false,
    },
  ]);

it('restores a pending appended repository naming a real integration branch (spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month")', () => {
  expect(pendingRepositories(pendingWithBranch("main"))).toHaveLength(1);
  expect(pendingRepositories(pendingWithBranch("release/2026-12"))).toHaveLength(1);
  expect(pendingRepositories(pendingWithBranch("a".repeat(255)))).toHaveLength(1);
});

it('refuses a pending appended repository whose integration branch is not a Git branch name (spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month")', () => {
  for (const branch of ["main branch", "-main", "a..b", "release.lock", "feat/@{upstream}", "main\nnext", "HEAD", "@", "a".repeat(256)]) {
    expect(pendingRepositories(pendingWithBranch(branch))).toHaveLength(0);
  }
});
