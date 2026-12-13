import { expect, it } from "vitest";
import { transitionProblem } from "../src/projects/owner/definition.ts";

function projectWith(slopbot: Record<string, unknown>) {
  return {
    schemaVersion: "1",
    id: "catchup-demo",
    slug: "catchup-demo",
    name: "Project catchup-demo",
    eyebrow: "Open-source project",
    headline: "Reproducible research tooling for everyone.",
    description: "Build and maintain reproducible research tooling.",
    listingTier: "community",
    status: "paused",
    steward: {
      displayName: "member-51",
      kind: "individual",
      github: { actorId: "51", nodeId: "U_51", login: "member-51", type: "User", profileUrl: "https://github.com/member-51" },
      website: null,
    },
    authority: { state: "unverified", reason: "missing-repository-proof", role: "project-steward", repositoryId: "3101", repositoryNodeId: "R_3101", proof: null },
    terms: {
      revision: "draft-1",
      effectiveAt: "2026-11-01T00:00:00.000Z",
      paymentTransfersIp: false,
      retroactive: false,
      receiptPolicy: { state: "pending-authority-activation", activatedAt: null, bindings: [] },
      copyright: { model: "unknown", claimedLegalHolder: null, notice: null, legalCapacity: null, governanceResolution: null },
      repositoryLicense: { state: "verified", spdx: "MIT", url: "https://github.com/owner/catchup-demo/blob/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/LICENSE", commitSha: "a".repeat(40), fileSha256: "b".repeat(64) },
      inbound: { mode: "unknown", termsUrl: null, commitSha: null, fileSha256: null, version: null, acceptance: null },
      assignment: null,
      externalPrize: null,
    },
    repositories: [{ id: "owner/catchup-demo", displayName: "owner/catchup-demo", githubUrl: "https://github.com/owner/catchup-demo", description: "Research tooling repository.", integrationBranch: "main" }],
    skill: { id: "contribute-to-catchup-demo", publishAtRoot: false, sourcePath: "skills/project-contributor-template", publicPath: "/projects/catchup-demo/skill.md" },
    reviewSkill: { id: "review-catchup-demo-contributions", sourcePath: "skills/project-reviewer-template" },
    contribution: {
      approvedScope: "Bug fixes and documented features in the toolkit.",
      contributionGuide: "Branch from main and keep one change per pull request.",
      supportedTasks: "Reproduced bugs with a failing test.",
      requiredTests: "Run the test suite and attach the output.",
      reviewExpectations: "The failing test fails on the base and passes on the head.",
      securityContact: "security@example.org",
      closurePolicy: "Maintainers close duplicates.",
      maintainerNotes: "",
    },
    reward: { kind: "monthly-pool", currency: "USDC", chain: "ethereum", rewardStartAt: "2026-11-01T00:00:00.000Z", cycle: "calendar-month-utc", monthlyCapMinor: "1000000000", monthlyCapDisplay: "$1,000", committedMinor: "0", paymentMode: "disabled", feeBasisPoints: 200, unusedFunds: "rollover-without-cap-increase", fundingState: "pledged" },
    funding: { mode: "direct-noncustodial", disclosure: "Funds go directly to the project wallet. Slop does not hold or recover funds.", recordsPath: "funding/catchup-demo", addresses: [] },
    modelPolicy: { mode: "open-declared", disclosureRequired: true },
    links: { repository: "https://github.com/owner/catchup-demo", issues: "https://github.com/owner/catchup-demo/issues" },
    escrow: {
      schemaVersion: "1",
      effectiveCycle: "2026-11",
      chain: "ethereum",
      feeBasisPoints: 200,
      withdrawalFeeBasisPoints: 200,
      feeMode: "deduct-from-gross",
      deployments: [],
    },
    ...(Object.keys(slopbot).length > 0 ? { slopbot } : {}),
  };
}

it('A catch-up pause ends at most fourteen days after it starts, to the minute (spec/backend/backlogRule.md, "A catch-up pause keeps a project in rotation for at most fourteen days")', () => {
  const now = "2026-12-01T00:01:00.000Z";
  const start = projectWith({});
  expect(transitionProblem(start, projectWith({ catchUpUntil: "2026-12-15T00:01:00.000Z" }), now)).toBeUndefined();
  expect(transitionProblem(start, projectWith({ catchUpUntil: "2026-12-15T00:59:00.000Z" }), now)).toBe(
    "project.slopbot.catchUpUntil must start a pause at most fourteen days ahead and at most once per UTC month",
  );

  const history = [{ startedAt: "2026-12-01T00:01:00.000Z" }];
  const running = projectWith({ catchUpUntil: "2026-12-15T00:10:00.000Z", catchUpHistory: history });
  expect(
    transitionProblem(running, projectWith({ catchUpUntil: "2026-12-15T00:59:00.000Z", catchUpHistory: history }), "2026-12-10T00:00:00.000Z"),
  ).toBe("project.slopbot.catchUpUntil cannot move a running pause past fourteen days from its start");
  expect(
    transitionProblem(running, projectWith({ catchUpUntil: "2026-12-15T00:05:00.000Z", catchUpHistory: history }), "2026-12-10T00:00:00.000Z"),
  ).toBeUndefined();
});
