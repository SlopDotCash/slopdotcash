// spec/security/program.md, "Receipt terms come only from the open published revision"; spec/security/reportingReadiness.md, "Only a fresh, enabled, verified observation is ready"
import { D1, type Statement } from "@repo/platform/d1";
import { settableClock } from "@repo/platform/testing/clock";
import { type ProjectView, Registry } from "@repo/ports/backend";
import { ReportingReadiness } from "@repo/ports/slopbot";
import { Effect, Layer } from "effect";
import { describe, expect, it } from "vitest";
import { intakeSettings, readiness } from "../src/intake/availability.vibe";
import { ReportingPrograms, reportingProgramsLive } from "../src/receipt/program.vibe";

function manifestWithClosesAt(closesAt: string | null): string {
  return JSON.stringify({
    repositories: [{ id: "slop-test/bounty" }],
    securityBounty: {
      status: "open",
      amount: { grossMinor: "1000000", currency: "USDC", decimals: 6 },
      capacity: { awards: 3, closesAt },
      approvers: {
        technical: [{ githubId: "100" }],
        financial: [{ githubId: "200" }],
        dispute: [{ githubId: "300" }],
      },
      intake: { repository: "slop-test/bounty" },
      scope: { exclusions: [] },
    },
  });
}

function revisionD1(closesAt: string | null, createdAt = "2026-01-01T00:00:00.000Z"): Layer.Layer<D1> {
  const row = { revision: 1, manifest: manifestWithClosesAt(closesAt), created_at: createdAt };
  return Layer.succeed(D1, {
    all: (_statement: Statement) => Effect.succeed([row]),
    run: (_statement: Statement) => Effect.succeed(0),
    batch: (statements: ReadonlyArray<Statement>) => Effect.succeed(statements.map(() => ({ rows: [], changes: 0 }))),
  } satisfies D1.Shape);
}

function runAtReceipt(closesAt: string | null, receivedAt: string) {
  const layer = Layer.provide(reportingProgramsLive, revisionD1(closesAt));
  return Effect.runPromise(
    Effect.provide(
      Effect.flatMap(ReportingPrograms, (programs) => programs.atReceipt({ projectId: "demo-project", receivedAt })),
      layer,
    ),
  );
}

const projectView: ProjectView = {
  projectId: "demo-project",
  revision: 1,
  manifestSha256: "a".repeat(64),
  rowStatus: "Active",
  manifestStatus: "Active",
  listingTier: "Community",
  retirement: "NotRetired",
  stewardGithubId: "900",
  stewardAccount: "UserSteward",
  listing: { fromApplication: false },
  repositories: [{ id: "1001", nodeId: "R_demo", fullName: "slop-test/bounty", integrationBranch: "main", aliases: [] }],
  closureConsent: false,
};

function runReadiness(closesAt: string | undefined, nowIso: string) {
  const clock = settableClock(Date.parse(nowIso));
  const layer = Layer.mergeAll(
    clock.layer,
    intakeSettings({ mode: "on", automatic: false }),
    Layer.succeed(Registry, {
      project: () => Effect.succeed(projectView),
      byRepository: () => Effect.succeed(undefined),
      byPath: () => Effect.succeed(undefined),
      active: () => Effect.succeed([]),
      pausedProjects: () => Effect.succeed([]),
      appendVaultRegistration: () => Effect.die(new Error("unused")),
      fence: () => Effect.die(new Error("unused")),
    } satisfies Registry.Shape),
    Layer.succeed(ReportingPrograms, {
      current: () => Effect.succeed({
        repository: "slop-test/bounty",
        approvers: undefined,
        status: "open",
        closesAt,
        acknowledgeHours: 0,
      }),
      atReceipt: () => Effect.succeed(undefined),
      unbanned: () => Effect.die(new Error("unused")),
    } satisfies ReportingPrograms.Shape),
    Layer.succeed(ReportingReadiness, {
      current: () => Effect.succeed(undefined),
    } satisfies ReportingReadiness.Shape),
  );
  return Effect.runPromise(Effect.provide(readiness("demo-project"), layer));
}

describe("security bounty closing timestamp fail-closed checks", () => {
  it("atReceipt refuses to freeze paid terms for invalid, impossible, or non-ISO closesAt values", async () => {
    for (const bad of ["not-a-timestamp", "", "2026-02-30T00:00:00.000Z", "Dec 31 2099"]) {
      const receipt = await runAtReceipt(bad, "2026-03-01T00:00:00.000Z");
      expect(receipt).toBeDefined();
      expect(receipt?.terms).toBeUndefined();
    }
  });

  it("atReceipt refuses to freeze paid terms when receivedAt is malformed", async () => {
    const receipt = await runAtReceipt("2026-12-31T00:00:00.000Z", "not-a-timestamp");
    expect(receipt).toBeDefined();
    expect(receipt?.terms).toBeUndefined();
  });

  it("atReceipt freezes paid terms for valid open timestamps and closes at or after closesAt", async () => {
    const noClose = await runAtReceipt(null, "2026-03-01T00:00:00.000Z");
    expect(noClose?.terms?.grossMinor).toBe("1000000");

    const beforeClose = await runAtReceipt("2026-12-31T00:00:00.000Z", "2026-12-30T23:59:59Z");
    expect(beforeClose?.terms?.grossMinor).toBe("1000000");

    const atClose = await runAtReceipt("2026-12-31T00:00:00.000Z", "2026-12-31T00:00:00.000Z");
    expect(atClose?.terms).toBeUndefined();
  });

  it("intake readiness reports paidParticipation as closed for invalid, impossible, or non-ISO closesAt values", async () => {
    for (const bad of ["not-a-timestamp", "", "2026-02-30T00:00:00.000Z", "Dec 31 2099"]) {
      const result = await runReadiness(bad, "2026-03-01T12:00:00.000Z");
      expect(result.paidParticipation).toBe("closed");
    }
  });

  it("intake readiness keeps paidParticipation open for valid future or absent closesAt and closed at or after closesAt", async () => {
    const noClose = await runReadiness(undefined, "2026-03-01T12:00:00.000Z");
    expect(noClose.paidParticipation).toBe("open");

    const futureClose = await runReadiness("2026-03-02T00:00:00.000Z", "2026-03-01T12:00:00.000Z");
    expect(futureClose.paidParticipation).toBe("open");

    const atClose = await runReadiness("2026-03-01T12:00:00.000Z", "2026-03-01T12:00:00.000Z");
    expect(atClose.paidParticipation).toBe("closed");
  });
});
