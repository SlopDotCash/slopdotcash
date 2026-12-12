// spec/contributor/evaluationRun.md, "A run records its evaluation mark once, with the revision that accepted it"; spec/contributor/evaluationRun.md, "The server accepts the evaluation run before any branch, and a refused PR is closed"; spec/contributor/evaluationRun.md, "The public evaluation feed lists every author-opened pull request on a marked run"; spec/contributor/traceServer.md, "A pull request's merge or close reaches the runs that opened it from GitHub, never from the agent"; spec/backend/evaluationOptIn.md, "A project accepts evaluation runs only after its owner saved Yes"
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

interface Identity {
  readonly provider: string;
  readonly model: string;
  readonly client: string;
  readonly clientVersion: string;
}

interface OpenedOptions extends Identity {
  readonly pullRequest: string;
  readonly pullRequestNodeId: string;
  readonly evaluationRun?: string;
}

interface Started {
  readonly projectId: string;
  readonly evaluationRun: string;
  readonly serverRunId: string;
}

type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

interface Transport {
  readonly fetchImpl: Fetch;
  readonly assertionProvider: () => Promise<string>;
}

interface Receipts {
  recordPullRequestOpened(options: OpenedOptions, transport: Transport & { readonly now: () => string }): Promise<Opened>;
  startEvaluationRun(identity: Identity, transport: Transport & { readonly entropy: Uint8Array }): Promise<Started>;
}

const traceAuthority = "https://api.slop.cash";

/** @throws {never} */
async function publishRevision(site: Site, revision: number, slopbot: Readonly<Record<string, unknown>>): Promise<void> {
  const text = JSON.stringify({ id: "slop-test", slopbot }, null, 2);
  const digest = createHash("sha256").update(text).digest("hex");
  const at = `2026-11-1${revision}T00:00:00.000Z`;
  await site.rows("INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, actor_github_id, actor_github_login, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", "slop-test", revision, text, digest, `Revision ${revision}`, "41", "member-41", at);
  if (revision === 1) await site.rows("INSERT INTO projects (id, status, revision, manifest, manifest_sha256, created_at, updated_at) VALUES (?, 'active', ?, ?, ?, ?, ?)", "slop-test", revision, text, digest, "2026-11-01T00:00:00.000Z", at);
  else await site.rows("UPDATE projects SET revision = ?, manifest = ?, manifest_sha256 = ?, updated_at = ? WHERE id = ?", revision, text, digest, at, "slop-test");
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
    const fetchImpl: Fetch = async (input, init = {}) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.origin !== traceAuthority) throw new Error(`the command reached ${url.origin}`);
      const answer = await site.call(`${url.pathname}${url.search}`, {
        method: init.method ?? "GET",
        headers: Object.fromEntries(new Headers(init.headers)),
        ...(typeof init.body === "string" ? { body: init.body } : {}),
      });
      return new Response(typeof answer.body === "string" ? answer.body : JSON.stringify(answer.body), { status: answer.status, headers: { "content-type": answer.headers["content-type"] ?? "application/json" } });
    };
    const transport = { fetchImpl, assertionProvider: () => site.assertion(author.login) };
    const opening = { ...transport, now: () => at };
    const entropy = (byte: number) => ({ ...transport, entropy: new Uint8Array(12).fill(byte) });
    const identity: Identity = { provider: "anthropic", model: "claude-opus-4-1", client: "claude-code", clientVersion: "2.0.0" };
    const ordinary: OpenedOptions = { ...identity, pullRequest: "https://github.com/slop-test/widget/pull/7", pullRequestNodeId: "PR_kwDOevaluationOrdinary7" };
    const evaluated: OpenedOptions = { ...identity, pullRequest: "https://github.com/slop-test/widget/pull/8", pullRequestNodeId: "PR_kwDOevaluationMarked8" };
    const marks = () => site.rows("SELECT run_id, github_user_id, project_id, project_revision FROM evaluation_runs");
    const feed = async () => (await site.call("/api/v1/evaluation-pull-requests")).body;

    await publishRevision(site, 1, {});
    await expect(receipts.startEvaluationRun(identity, entropy(1))).rejects.toThrow("trace run creation request returned HTTP 409");
    await publishRevision(site, 2, { evaluationRuns: false });
    await expect(receipts.startEvaluationRun(identity, entropy(2))).rejects.toThrow("trace run creation request returned HTTP 409");
    const plain = await receipts.recordPullRequestOpened(ordinary, opening);
    expect({ runs: await site.rows("SELECT client_run_id FROM trace_runs"), marks: await marks() }).toEqual({ runs: [{ client_run_id: "pr_opened_PR_kwDOevaluationOrdinary7" }], marks: [] });
    await expect(receipts.recordPullRequestOpened({ ...evaluated, evaluationRun: "evaluation_not-an-accepted-id" }, opening)).rejects.toThrow("--evaluation-run must be the id evaluation returned");

    await publishRevision(site, 3, { evaluationRuns: true });
    const started = await receipts.startEvaluationRun(identity, entropy(3));
    expect(started).toMatchObject({ projectId: "slop-test", evaluationRun: `evaluation_${"03".repeat(12)}` });
    expect(await marks()).toEqual([{ run_id: started.serverRunId, github_user_id: author.githubId, project_id: "slop-test", project_revision: 3 }]);

    await publishRevision(site, 4, { evaluationRuns: false });
    await expect(site.rows("INSERT INTO evaluation_runs (run_id, github_user_id, project_id, project_revision, created_at) VALUES (?, ?, ?, ?, ?)", plain.serverRunId, author.githubId, "slop-test", 3, at)).rejects.toThrow("the current project revision does not accept evaluation runs");
    const opened = await receipts.recordPullRequestOpened({ ...evaluated, evaluationRun: started.evaluationRun }, opening);
    const again = await receipts.recordPullRequestOpened({ ...evaluated, evaluationRun: started.evaluationRun }, opening);
    await expect(receipts.recordPullRequestOpened({ ...evaluated, clientVersion: "2.0.1", evaluationRun: started.evaluationRun }, opening)).rejects.toThrow("trace run creation request returned HTTP 409");
    await expect(receipts.startEvaluationRun(identity, entropy(4))).rejects.toThrow("trace run creation request returned HTTP 409");
    expect({ opened: opened.serverRunId, again: again.serverRunId, ordinary: (await receipts.recordPullRequestOpened(ordinary, opening)).serverRunId }).toEqual({ opened: started.serverRunId, again: started.serverRunId, ordinary: plain.serverRunId });
    const [times] = await site.rows(
      "SELECT mark.created_at AS markRecordedAt, event.created_at AS openedRecordedAt FROM evaluation_runs mark JOIN run_progress_events event ON event.run_id = mark.run_id WHERE mark.run_id = ? AND event.kind = 'pull_request_opened'",
      started.serverRunId,
    );
    expect([typeof times?.["markRecordedAt"], typeof times?.["openedRecordedAt"]]).toEqual(["string", "string"]);
    const second: OpenedOptions = { ...evaluated, pullRequest: "https://github.com/slop-test/widget/pull/9", pullRequestNodeId: "PR_kwDOevaluationMarked9" };
    await site.rows(
      "INSERT INTO run_progress_events (id, run_id, github_user_id, kind, occurred_at, source, github_object_id, github_url, head_sha, created_at, idempotency_key) SELECT 'event-second', run_id, github_user_id, kind, occurred_at, source, ?, ?, NULL, '2099-01-01T00:00:00.000Z', 'event-key-second' FROM run_progress_events WHERE run_id = ? AND kind = 'pull_request_opened'",
      second.pullRequestNodeId,
      second.pullRequest,
      started.serverRunId,
    );
    const report = async (deliveryId: string, outcome: "merged" | "closed" | "reopened", occurredAt: string, pullRequestNodeId = evaluated.pullRequestNodeId) => {
      const answer = await site.call("/api/v1/test/pull-request-outcome", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ deliveryId, pullRequestNodeId, authorGithubId: author.githubId, outcome, occurredAt, mergeCommitSha: outcome === "merged" ? "c".repeat(40) : null }),
      });
      expect(answer).toMatchObject({ status: 200, body: { recorded: 1 } });
    };
    const listing = { runId: started.serverRunId, githubUserId: author.githubId, projectId: "slop-test", repository: "slop-test/widget", pullRequestNodeId: evaluated.pullRequestNodeId, ...times };
    const feedShows = async (first: unknown, other: unknown) => {
      expect(await feed()).toEqual({
        evaluations: [
          { ...listing, outcome: first },
          { ...listing, pullRequestNodeId: second.pullRequestNodeId, openedRecordedAt: "2099-01-01T00:00:00.000Z", outcome: other },
        ],
        nextCursor: null,
      });
    };
    await feedShows(null, null);
    await report("evaluation-closed", "closed", "2026-12-03T10:00:00Z");
    await feedShows({ outcome: "closed", at: "2026-12-03T10:00:00.000Z", mergeCommitSha: null }, null);
    await report("evaluation-reopened", "reopened", "2026-12-03T11:00:00Z");
    await feedShows(null, null);
    await report("evaluation-merged", "merged", "2026-12-03T12:00:00Z");
    await report("evaluation-second", "closed", "2026-12-03T13:00:00Z", second.pullRequestNodeId);
    await feedShows({ outcome: "merged", at: "2026-12-03T12:00:00.000Z", mergeCommitSha: "c".repeat(40) }, { outcome: "closed", at: "2026-12-03T13:00:00.000Z", mergeCommitSha: null });
    await expect(site.rows("UPDATE evaluation_runs SET project_revision = 4")).rejects.toThrow("evaluation runs are append-only");
    await expect(site.rows("DELETE FROM evaluation_runs")).rejects.toThrow("evaluation runs are append-only");
    expect(await marks()).toHaveLength(1);
  } finally {
    await site.dispose();
    removeRoot(assets);
    removeRoot(checkout);
  }
}
