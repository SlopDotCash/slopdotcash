// spec/contributor/evaluationRun.md, "A run records its evaluation mark once, with the revision that accepted it"; spec/contributor/evaluationRun.md, "The evaluation command stops unless the current public revision saved Yes"; spec/backend/evaluationOptIn.md, "A project accepts evaluation runs only after its owner saved Yes"
import { createHash } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect } from "vitest";
import { type Site, author, startSite } from "../harness.ts";
import { removeRoot } from "./fixture.ts";
import { committedSkill } from "./opened.ts";

interface Opened {
  readonly serverRunId: string;
}

interface OpenedOptions {
  readonly pullRequest: string;
  readonly pullRequestNodeId: string;
  readonly provider: string;
  readonly model: string;
  readonly client: string;
  readonly clientVersion: string;
  readonly evaluation?: boolean;
}

type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

interface Receipts {
  recordPullRequestOpened(options: OpenedOptions, transport: {
    readonly fetchImpl: Fetch;
    readonly assertionProvider: () => Promise<string>;
    readonly now: () => string;
  }): Promise<Opened>;
  evaluationAccepted(transport: { readonly fetchImpl: Fetch }): Promise<{ readonly projectId: string; readonly revision: number }>;
}

const traceAuthority = "https://api.slop.cash";
const projectAuthority = "https://slop.cash/api/v1/projects/slop-test";

/** @throws {never} */
async function publishRevision(site: Site, revision: number, slopbot: Readonly<Record<string, unknown>>): Promise<void> {
  const text = JSON.stringify({ id: "slop-test", slopbot }, null, 2);
  const digest = createHash("sha256").update(text).digest("hex");
  const at = `2026-11-1${revision}T00:00:00.000Z`;
  await site.rows("INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, actor_github_id, actor_github_login, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", "slop-test", revision, text, digest, `Revision ${revision}`, "41", "member-41", at);
  if (revision === 1) await site.rows("INSERT INTO projects (id, status, revision, manifest, manifest_sha256, created_at, updated_at) VALUES (?, 'active', ?, ?, ?, ?, ?)", "slop-test", revision, text, digest, "2026-11-01T00:00:00.000Z", at);
  else await site.rows("UPDATE projects SET revision = ?, manifest = ?, manifest_sha256 = ?, updated_at = ? WHERE id = ?", revision, text, digest, at, "slop-test");
}

function detail(project: Readonly<Record<string, unknown>>): Response {
  return new Response(JSON.stringify({ schemaVersion: "1", project, revision: 3, manifestSha256: "0".repeat(64), updatedAt: "2026-11-13T00:00:00.000Z", skillsPublished: true, vetting: {} }), { status: 200, headers: { "content-type": "application/json" } });
}

/** @throws {Error} */
export async function anEvaluationRunNeedsTheProjectsSavedYes(): Promise<void> {
  const assets = mkdtempSync(join(tmpdir(), "slop-evaluation-site-"));
  const checkout = mkdtempSync(join(tmpdir(), "slop-evaluation-skill-"));
  const site = await startSite(assets);
  try {
    const at = new Date().toISOString();
    await site.rows("INSERT INTO private_intake_status (singleton, enabled, verified_at) VALUES (1, 1, ?) ON CONFLICT(singleton) DO UPDATE SET enabled = excluded.enabled, verified_at = excluded.verified_at", at);
    const receipts = (await import(pathToFileURL(committedSkill(checkout)).href)) as Receipts;

    const reads: string[] = [];
    const answering = (answer: (url: string, init: RequestInit) => Promise<Response>): Fetch => async (input, init = {}) => {
      const url = input instanceof Request ? input.url : String(input);
      reads.push(`${init.method ?? "GET"} ${url} redirect=${init.redirect}`);
      return answer(url, init);
    };
    await expect(receipts.evaluationAccepted({ fetchImpl: answering(async () => detail({ id: "slop-test", slopbot: {} })) })).rejects.toThrow("project slop-test has not opted in to evaluation runs; open no pull request for this evaluation run");
    await expect(receipts.evaluationAccepted({ fetchImpl: answering(async () => detail({ id: "slop-test", slopbot: { evaluationRuns: false } })) })).rejects.toThrow("has not opted in");
    await expect(receipts.evaluationAccepted({ fetchImpl: answering(async () => detail({ id: "other-project", slopbot: { evaluationRuns: true } })) })).rejects.toThrow("evaluation opt-in read named a different project");
    await expect(receipts.evaluationAccepted({ fetchImpl: answering(async () => { throw new TypeError("redirect refused"); }) })).rejects.toThrow("evaluation opt-in read request failed");
    await expect(receipts.evaluationAccepted({ fetchImpl: answering(async () => new Response("{}", { status: 503 })) })).rejects.toThrow("evaluation opt-in read request returned HTTP 503");
    expect(await receipts.evaluationAccepted({ fetchImpl: answering(async () => detail({ id: "slop-test", slopbot: { evaluationRuns: true } })) })).toEqual({ projectId: "slop-test", revision: 3 });
    expect(new Set(reads)).toEqual(new Set([`GET ${projectAuthority} redirect=error`]));

    const fetchImpl: Fetch = async (input, init = {}) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.origin !== traceAuthority) throw new Error(`the opened command reached ${url.origin}`);
      const answer = await site.call(`${url.pathname}${url.search}`, {
        method: init.method ?? "GET",
        headers: Object.fromEntries(new Headers(init.headers)),
        ...(typeof init.body === "string" ? { body: init.body } : {}),
      });
      return new Response(typeof answer.body === "string" ? answer.body : JSON.stringify(answer.body), { status: answer.status, headers: { "content-type": answer.headers["content-type"] ?? "application/json" } });
    };
    const transport = { fetchImpl, assertionProvider: () => site.assertion(author.login), now: () => at };
    const base = { provider: "anthropic", model: "claude-opus-4-1", client: "claude-code", clientVersion: "2.0.0" };
    const ordinary: OpenedOptions = { ...base, pullRequest: "https://github.com/slop-test/widget/pull/7", pullRequestNodeId: "PR_kwDOevaluationOrdinary7" };
    const evaluated: OpenedOptions = { ...base, pullRequest: "https://github.com/slop-test/widget/pull/8", pullRequestNodeId: "PR_kwDOevaluationMarked8", evaluation: true };
    const runsOf = (node: string) => site.rows("SELECT id FROM trace_runs WHERE client_run_id = ?", `pr_opened_${node}`);

    await publishRevision(site, 1, {});
    await expect(receipts.recordPullRequestOpened(evaluated, transport)).rejects.toThrow("trace run creation request returned HTTP 409");
    expect(await runsOf(evaluated.pullRequestNodeId)).toEqual([]);

    await publishRevision(site, 2, { evaluationRuns: false });
    await expect(receipts.recordPullRequestOpened(evaluated, transport)).rejects.toThrow("trace run creation request returned HTTP 409");
    const plain = await receipts.recordPullRequestOpened(ordinary, transport);
    expect(await site.rows("SELECT run_id FROM evaluation_runs")).toEqual([]);

    await publishRevision(site, 3, { evaluationRuns: true });
    const first = await receipts.recordPullRequestOpened(evaluated, transport);
    const again = await receipts.recordPullRequestOpened(evaluated, transport);
    expect(again.serverRunId).toBe(first.serverRunId);
    expect(await site.rows("SELECT run_id, github_user_id, project_id, project_revision FROM evaluation_runs")).toEqual([
      { run_id: first.serverRunId, github_user_id: author.githubId, project_id: "slop-test", project_revision: 3 },
    ]);

    await publishRevision(site, 4, { evaluationRuns: false });
    expect((await receipts.recordPullRequestOpened(evaluated, transport)).serverRunId).toBe(first.serverRunId);
    expect((await receipts.recordPullRequestOpened(ordinary, transport)).serverRunId).toBe(plain.serverRunId);
    await expect(site.rows("UPDATE evaluation_runs SET project_revision = 4")).rejects.toThrow("evaluation runs are append-only");
    await expect(site.rows("DELETE FROM evaluation_runs")).rejects.toThrow("evaluation runs are append-only");
    expect(await site.rows("SELECT COUNT(*) AS marks FROM evaluation_runs")).toEqual([{ marks: 1 }]);
  } finally {
    await site.dispose();
    removeRoot(assets);
    removeRoot(checkout);
  }
}
