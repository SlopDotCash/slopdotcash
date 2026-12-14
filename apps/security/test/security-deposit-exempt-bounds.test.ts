import { describe, expect, it } from "@effect/vitest";
import { DatabaseFailure, type D1Error } from "@repo/platform/d1";
import { Roles } from "@repo/platform/roles";
import { Authority, ProjectParticipation, type AuthorityRead, type ProjectView } from "@repo/ports/backend";
import { Effect, Exit, Layer } from "effect";
import type { ProgramApprovers } from "../src/caseAuthority/snapshot.vibe";
import { depositExempt, type ExemptionRead } from "../src/deposit/exempt.vibe";
import type { ReportingProgram } from "../src/receipt/program.vibe";

function makeProject(overrides: Partial<ProjectView> = {}): ProjectView {
  return {
    projectId: "proj-1",
    revision: 1,
    manifestSha256: "a".repeat(64),
    rowStatus: "Active",
    manifestStatus: "Active",
    listingTier: "Community",
    retirement: "NotRetired",
    stewardGithubId: "900",
    stewardAccount: "UserSteward",
    listing: { fromApplication: false },
    repositories: [
      {
        id: "1001",
        nodeId: "R_repo1",
        fullName: "acme/repo1",
        integrationBranch: "main",
        aliases: [],
      },
    ],
    closureConsent: false,
    ...overrides,
  };
}

function makeProgram(overrides: Partial<ReportingProgram> = {}): ReportingProgram {
  return {
    repository: "acme/repo1",
    approvers: {
      technical: ["201"],
      financial: ["202"],
      dispute: ["203"],
      sponsor: ["204"],
    },
    status: "open",
    closesAt: undefined,
    acknowledgeHours: 48,
    ...overrides,
  };
}

function runExempt(
  read: ExemptionRead,
  deps: {
    readonly roleHas?: (githubId: string, role: string) => Effect.Effect<boolean>;
    readonly participated?: (projectId: string, githubId: string) => Effect.Effect<boolean, D1Error>;
    readonly authority?: (input: { readonly actorGithubId: string; readonly repositoryId: string }) => Effect.Effect<AuthorityRead>;
  } = {},
) {
  const layer = Layer.mergeAll(
    Layer.succeed(Roles, {
      has: (githubId, role) => (deps.roleHas ? deps.roleHas(githubId, role) : Effect.succeed(false)),
      isTeam: () => Effect.succeed(false),
      snapshot: () => Effect.succeed([]),
      ownerSession: () => Effect.succeed(undefined),
    }),
    Layer.succeed(ProjectParticipation, {
      participated: (projectId, githubId) =>
        deps.participated ? deps.participated(projectId, githubId) : Effect.succeed(false),
    }),
    Layer.succeed(Authority, {
      repository: (input) =>
        deps.authority
          ? deps.authority(input)
          : Effect.succeed({
              actorGithubId: input.actorGithubId,
              repositoryId: input.repositoryId,
              installation: "InstallationMissing",
              permission: "PermissionDenied",
            }),
    }),
  );
  return Effect.runPromise(Effect.provide(depositExempt(read), layer));
}

describe(`depositExempt fail-closed bounds (spec/security/reportDeposit.md, "A deposit is asked only with a new case, at a rate in force, from a reporter who is not exempt")`, () => {
  it("refuses unbound AuthorityRead responses and treats unreadable GitHub failures/defects as non-exempt", async () => {
    const read: ExemptionRead = {
      project: makeProject(),
      program: makeProgram(),
      reporterGithubId: "42",
    };

    const wrongActor = await runExempt(read, {
      authority: () =>
        Effect.succeed({
          actorGithubId: "999",
          repositoryId: "1001",
          installation: "Installed",
          permission: "PermissionVerified",
        }),
    });
    expect(wrongActor).toBe(false);

    const wrongRepo = await runExempt(read, {
      authority: () =>
        Effect.succeed({
          actorGithubId: "42",
          repositoryId: "2002",
          installation: "Installed",
          permission: "PermissionVerified",
        }),
    });
    expect(wrongRepo).toBe(false);

    const inheritedAuthority = Object.create({
      actorGithubId: "42",
      repositoryId: "1001",
      installation: "Installed",
      permission: "PermissionVerified",
    }) as AuthorityRead;
    expect(await runExempt(read, { authority: () => Effect.succeed(inheritedAuthority) })).toBe(false);

    const getterAuthority = {} as AuthorityRead;
    Object.defineProperty(getterAuthority, "installation", {
      enumerable: true,
      get: () => {
        throw new Error("getter boom");
      },
    });
    expect(await runExempt(read, { authority: () => Effect.succeed(getterAuthority) })).toBe(false);

    const revoked = Proxy.revocable(
      {
        actorGithubId: "42",
        repositoryId: "1001",
        installation: "Installed",
        permission: "PermissionVerified",
      } satisfies AuthorityRead,
      {},
    );
    revoked.revoke();
    expect(await runExempt(read, { authority: () => Effect.succeed(revoked.proxy) })).toBe(false);

    const defectResult = await runExempt(read, {
      authority: () => Effect.die(new Error("github unreadable")),
    });
    expect(defectResult).toBe(false);

    const syncThrowResult = await runExempt(read, {
      authority: () => {
        throw new Error("sync github outage");
      },
    });
    expect(syncThrowResult).toBe(false);

    const unexpectedFailResult = await runExempt(read, {
      authority: () => Effect.fail("github_503") as unknown as Effect.Effect<AuthorityRead>,
    });
    expect(unexpectedFailResult).toBe(false);
  });

  it("fails closed on invalid ids, non-array approvers, sparse/inherited/hostile carriers, and truthy non-booleans", async () => {
    let roleCalls = 0;
    let participationCalls = 0;
    let authorityCalls = 0;
    const countingDeps = {
      roleHas: () => {
        roleCalls += 1;
        return Effect.succeed(true);
      },
      participated: () => {
        participationCalls += 1;
        return Effect.succeed(true);
      },
      authority: (input: { readonly actorGithubId: string; readonly repositoryId: string }) => {
        authorityCalls += 1;
        return Effect.succeed({
          actorGithubId: input.actorGithubId,
          repositoryId: input.repositoryId,
          installation: "Installed" as const,
          permission: "PermissionVerified" as const,
        });
      },
    };

    for (const badId of ["", "   ", "0", "042", " 42 ", "42\u200b", "abc", undefined as unknown as string]) {
      const res = await runExempt(
        {
          project: makeProject({ stewardGithubId: badId ?? "" }),
          program: makeProgram({
            approvers: { technical: [badId ?? ""], financial: [], dispute: [], sponsor: [] },
          }),
          reporterGithubId: badId,
        },
        countingDeps,
      );
      expect(res).toBe(false);
    }
    expect(roleCalls).toBe(0);
    expect(participationCalls).toBe(0);
    expect(authorityCalls).toBe(0);

    const stringApprover = await runExempt({
      project: makeProject(),
      program: {
        ...makeProgram(),
        approvers: {
          technical: "142" as unknown as ReadonlyArray<string>,
          financial: [],
          dispute: [],
          sponsor: [],
        },
      },
      reporterGithubId: "4",
    });
    expect(stringApprover).toBe(false);

    const throwingApproversProgram = makeProgram();
    Object.defineProperty(throwingApproversProgram, "approvers", {
      enumerable: true,
      get: () => {
        throw new Error("approvers boom");
      },
    });
    expect(
      await runExempt({
        project: makeProject(),
        program: throwingApproversProgram,
        reporterGithubId: "42",
      }),
    ).toBe(false);

    const inheritedProject = Object.create(makeProject({ stewardGithubId: "42" })) as ProjectView;
    expect(
      await runExempt({
        project: inheritedProject,
        program: undefined,
        reporterGithubId: "42",
      }),
    ).toBe(false);

    let sparseAuthCalls = 0;
    const sparseRepos = new Array<ProjectView["repositories"][number]>(1);
    expect(
      await runExempt(
        {
          project: makeProject({ repositories: sparseRepos }),
          program: undefined,
          reporterGithubId: "42",
        },
        {
          authority: (input) => {
            sparseAuthCalls += 1;
            return Effect.succeed({
              actorGithubId: input.actorGithubId,
              repositoryId: input.repositoryId,
              installation: "Installed",
              permission: "PermissionVerified",
            });
          },
        },
      ),
    ).toBe(false);
    expect(sparseAuthCalls).toBe(0);

    expect(
      await runExempt(
        {
          project: makeProject(),
          program: undefined,
          reporterGithubId: "42",
        },
        {
          roleHas: () => Effect.succeed("moderator" as unknown as boolean),
          participated: () => Effect.succeed(1 as unknown as boolean),
        },
      ),
    ).toBe(false);

    const revokedRead = Proxy.revocable<ExemptionRead>(
      { project: makeProject(), program: makeProgram(), reporterGithubId: "900" },
      {},
    );
    revokedRead.revoke();
    expect(await runExempt(revokedRead.proxy, countingDeps)).toBe(false);
    expect(roleCalls).toBe(0);
  });

  it("preserves valid exemptions (including null-prototype carriers) and ReadFailure propagation", async () => {
    expect(
      await runExempt(
        { project: makeProject(), program: undefined, reporterGithubId: "42" },
        { roleHas: (_id, role) => Effect.succeed(role === "moderator") },
      ),
    ).toBe(true);

    const nullProject = Object.assign(Object.create(null) as Record<string, unknown>, makeProject({ stewardGithubId: "900" })) as unknown as ProjectView;
    const nullRead = Object.assign(Object.create(null) as Record<string, unknown>, {
      project: nullProject,
      program: undefined,
      reporterGithubId: "900",
    }) as unknown as ExemptionRead;
    expect(await runExempt(nullRead)).toBe(true);

    expect(
      await runExempt({
        project: makeProject({ stewardAccount: "OrganizationSteward", stewardGithubId: "900" }),
        program: undefined,
        reporterGithubId: "900",
      }),
    ).toBe(false);

    const nullApprovers = Object.assign(Object.create(null) as Record<string, unknown>, {
      technical: ["201"],
      financial: ["202"],
      dispute: ["203"],
      sponsor: ["204"],
    }) as unknown as ProgramApprovers;
    const nullProgram = Object.assign(Object.create(null) as Record<string, unknown>, {
      ...makeProgram(),
      approvers: nullApprovers,
    }) as unknown as ReportingProgram;
    expect(await runExempt({ project: makeProject(), program: nullProgram, reporterGithubId: "201" })).toBe(true);
    expect(await runExempt({ project: makeProject(), program: nullProgram, reporterGithubId: "202" })).toBe(true);
    expect(await runExempt({ project: makeProject(), program: nullProgram, reporterGithubId: "203" })).toBe(true);
    expect(await runExempt({ project: makeProject(), program: nullProgram, reporterGithubId: "204" })).toBe(false);

    expect(
      await runExempt(
        { project: makeProject(), program: undefined, reporterGithubId: "42" },
        { participated: (projectId, id) => Effect.succeed(projectId === "proj-1" && id === "42") },
      ),
    ).toBe(true);

    const failureLayer = Layer.mergeAll(
      Layer.succeed(Roles, {
        has: () => Effect.succeed(false),
        isTeam: () => Effect.succeed(false),
        snapshot: () => Effect.succeed([]),
        ownerSession: () => Effect.succeed(undefined),
      }),
      Layer.succeed(ProjectParticipation, {
        participated: () => Effect.fail(new DatabaseFailure({ operation: "all", message: "d1 unavailable" })),
      }),
      Layer.succeed(Authority, {
        repository: (input) =>
          Effect.succeed({
            actorGithubId: input.actorGithubId,
            repositoryId: input.repositoryId,
            installation: "Installed",
            permission: "PermissionVerified",
          }),
      }),
    );
    const exit = await Effect.runPromiseExit(
      Effect.provide(
        depositExempt({ project: makeProject(), program: undefined, reporterGithubId: "42" }),
        failureLayer,
      ),
    );
    expect(Exit.isFailure(exit)).toBe(true);

    const nullAuthority = Object.assign(Object.create(null) as Record<string, unknown>, {
      actorGithubId: "42",
      repositoryId: "1001",
      installation: "Installed",
      permission: "PermissionVerified",
    }) as unknown as AuthorityRead;
    expect(
      await runExempt(
        { project: makeProject(), program: undefined, reporterGithubId: "42" },
        { authority: () => Effect.succeed(nullAuthority) },
      ),
    ).toBe(true);
  });
});
