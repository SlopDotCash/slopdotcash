// spec/backend/projectRegistry.md, "Story: One repository belongs to one project and a restriction follows the repository"
import { Effect, Layer, ManagedRuntime } from "effect";
import { d1, sql } from "@repo/platform/d1";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { readMigrations } from "@repo/platform/testing/paths";
import { type ActiveRestriction, EnforcementRows } from "@repo/ports/security";
import type { Driver, Options } from "../../gen/backend__projectRegistry.conformance.ts";
import type { Claim, Event, Repositories, Restriction } from "../../gen/backend__projectRegistry.ts";
import { closureOf, identityOf, manifestOfProject, repositoryClaim } from "../../src/projectRegistry/claims.vibe";

const platform = -1;
const memory = openMemoryD1(readMigrations());
const db = memory.database;

let claims: Claim[] = [];
let restrictions: Restriction[] = [];
let released: Restriction[] = [];

function projectIdOf(project: number): string {
  return `reg-p${project}`;
}

function pathKeyOf(path: number): string {
  return `owner/path-${path}`;
}

function buildActiveRestrictions(): ActiveRestriction[] {
  const result: ActiveRestriction[] = [];
  for (const r of restrictions) {
    if (released.some((rel) => rel.project === r.project && rel.episode === r.episode)) continue;
    const owned = claims.filter((c) => c.project === r.project);
    for (const c of owned) {
      result.push({
        projectId: projectIdOf(r.project),
        repositoryGithubId: String(c.repository),
        repositoryKeys: [pathKeyOf(c.path), `github:${c.repository}`],
      });
    }
  }
  return result;
}

const enforcementLayer = Layer.succeed(EnforcementRows, {
  scope: () => Effect.succeed({ version: sql`'0'`, reads: [] }),
  decode: () => Effect.die("unused"),
  writes: () => Effect.succeed([]),
  generation: () => Effect.succeed(sql`0`),
  restrictions: () => Effect.sync(() => buildActiveRestrictions()),
  recordedAt: () => Effect.succeed(undefined),
  reinstatement: () => Effect.succeed({ pins: [], evidence: [] }),
});

const runtime = ManagedRuntime.make(Layer.mergeAll(d1(db), enforcementLayer));

function manifestTextFor(project: number, owned: ReadonlyArray<Claim>): string {
  const first = owned[0];
  return JSON.stringify({
    id: projectIdOf(project),
    status: "paused",
    listingTier: "community",
    steward: { github: { actorId: "1", nodeId: "U_1", login: "member-1" } },
    authority: { repositoryId: String(first.repository), repositoryNodeId: `R_${first.repository}` },
    terms: { repositoryLicense: { state: "verified", spdx: "MIT", url: null, commitSha: null, fileSha256: null } },
    repositories: owned.map((c) => ({ id: pathKeyOf(c.path), githubId: String(c.repository), nodeId: `R_${c.repository}` })),
    reward: { kind: "monthly-pool", chain: "base", fundingState: "pledged", committedMinor: "0", monthlyCapMinor: "0", paymentMode: "disabled" },
    funding: {},
  });
}

async function syncProjectDb(project: number): Promise<void> {
  const id = projectIdOf(project);
  const owned = claims.filter((c) => c.project === project);
  if (owned.length === 0) return;
  const text = manifestTextFor(project, owned);
  const digest = "0".repeat(64);
  const at = "2026-11-01T00:00:00.000Z";
  const existing = await db.prepare("SELECT revision FROM projects WHERE id = ?").bind(id).all();
  if (existing.results.length === 0) {
    await db.batch([
      db.prepare("INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, created_at) VALUES (?, 1, ?, ?, 'driver', ?)").bind(id, text, digest, at),
      db.prepare("INSERT INTO projects (id, status, revision, manifest, manifest_sha256, created_at, updated_at) VALUES (?, 'paused', 1, ?, ?, ?, ?)").bind(id, text, digest, at, at),
    ]);
  } else {
    const nextRevision = Number(existing.results[0]?.revision ?? 1) + 1;
    await db.batch([
      db.prepare("INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, created_at) VALUES (?, ?, ?, ?, 'driver', ?)").bind(id, nextRevision, text, digest, at),
      db.prepare("UPDATE projects SET revision = ?, manifest = ?, manifest_sha256 = ?, updated_at = ? WHERE id = ?").bind(nextRevision, text, digest, at, id),
    ]);
  }
  for (const c of owned) {
    await db.prepare("INSERT OR IGNORE INTO project_repositories (repository_key, project_id) VALUES (?, ?)").bind(pathKeyOf(c.path), id).run();
  }
}

async function seedInitial(): Promise<void> {
  claims = [
    { project: 1, repository: 1, path: 10 },
    { project: 2, repository: 2, path: 10 },
  ];
  restrictions = [];
  released = [];
  await syncProjectDb(1);
  await syncProjectDb(2);
}

async function dispatch(event: Event, by: number): Promise<"accepted" | "refused"> {
  if (by !== platform) return "refused";
  switch (event.type) {
    case "claim": {
      if (event.project <= 0 || event.repository <= 0 || event.path <= 0) return "refused";
      const projectClosure = await runtime.runPromise(closureOf(projectIdOf(event.project)));
      if (projectClosure.restricted && projectClosure.sourceProjectId === projectIdOf(event.project)) return "refused";
      const found = await runtime.runPromise(repositoryClaim({
        projectId: "__check__",
        repositoryId: String(event.repository),
        keys: [pathKeyOf(event.path)],
      }));
      if (found.listedBy !== undefined || found.restrictedBy !== undefined) return "refused";
      claims = [...claims, { project: event.project, repository: event.repository, path: event.path }];
      await syncProjectDb(event.project);
      return "accepted";
    }
    case "restrict": {
      const manifest = await runtime.runPromise(manifestOfProject(projectIdOf(event.project)));
      if (manifest === undefined || identityOf(manifest).githubIds.length === 0) return "refused";
      const currentClosure = await runtime.runPromise(closureOf(projectIdOf(event.project)));
      if (currentClosure.restricted && currentClosure.sourceProjectId === projectIdOf(event.project)) return "refused";
      restrictions = [...restrictions, { project: event.project, episode: restrictions.length + 1 }];
      return "accepted";
    }
    case "release": {
      const exists = restrictions.some((r) => r.project === event.project && r.episode === event.episode);
      const alreadyReleased = released.some((r) => r.project === event.project && r.episode === event.episode);
      if (!exists || alreadyReleased) return "refused";
      released = [...released, { project: event.project, episode: event.episode }];
      return "accepted";
    }
  }
}

async function observe(): Promise<Repositories> {
  for (const r of restrictions) {
    const isActive = !released.some((rel) => rel.project === r.project && rel.episode === r.episode);
    if (isActive) {
      const closure = await runtime.runPromise(closureOf(projectIdOf(r.project)));
      if (!closure.restricted) throw new Error(`active restriction on project ${r.project} was not observed by closureOf`);
    }
  }
  return {
    claims: [...claims],
    restrictions: [...restrictions],
    released: [...released],
  };
}

await seedInitial();

export const driver: Driver & AsyncDisposable = {
  reset: async () => {
    memory.reset();
    await seedInitial();
  },
  dispatch: (_key, event: Event, by) => dispatch(event, Number(by)),
  observe: () => observe(),
  [Symbol.asyncDispose]: async () => {
    await runtime.dispose();
    memory.close();
  },
};

export const options: Options = { keys: ["projectRegistry"], walks: 8, steps: 12 };
