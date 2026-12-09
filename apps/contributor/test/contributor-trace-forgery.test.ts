// spec/contributor/traceServer.md, "A trace doubles accepted work only through its own single opened pull request, finalized by the merge, with a passing structural check"
import { createHash } from "node:crypto";
import { Effect } from "effect";
import { afterAll, describe, expect, it } from "vitest";
import { sql } from "@repo/platform/d1";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { readMigrations } from "@repo/platform/testing/paths";
import { checkedJoin, doublingSql, listedDoublingSql, structureOf } from "../src/traces/qualification.vibe";

const encoder = new TextEncoder();
const finalizedAt = Date.parse("2026-12-06T12:00:00.000Z");

const forgedRun = { provider: "attacker-provider", model: "fake-model-1", client: "fake-client", repository: "Victim-Org/victim-repo" };

const header = (overrides: Readonly<Record<string, unknown>> = {}) => ({
  format: "slop-session-v1",
  cleaner: "slop-session-cleaner-1",
  provider: forgedRun.provider,
  model: forgedRun.model,
  client: forgedRun.client,
  repository: "victim-org/victim-repo",
  startedAt: "2026-12-06T11:00:00.000Z",
  endedAt: "2026-12-06T11:59:00.000Z",
  endCommit: "f".repeat(40),
  ...overrides,
});

const sessionBytes = (lines: ReadonlyArray<unknown>) => encoder.encode(lines.map((line) => JSON.stringify(line)).join("\n") + "\n");

const fabricated = sessionBytes([header(), { kind: "assistant", text: "invented work" }, { kind: "tool_call", tool: "Bash", args: { command: "echo never ran" } }]);

const structure = (bytes: Uint8Array, run = forgedRun) => Effect.runPromise(structureOf(bytes, run, finalizedAt));

const digestOf = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

describe("trace-doubling binding fields (H-1 regression)", () => {
  it("a fabricated session still passes the structural check, but its binding fields are recorded verbatim for the scoring binding", async () => {
    expect(await structure(fabricated)).toEqual({
      reason: "session_export",
      endCommit: "f".repeat(40),
      startedAt: "2026-12-06T11:00:00.000Z",
      endedAt: "2026-12-06T11:59:00.000Z",
    });
  });

  it("a random endCommit is recorded, not dropped, so scoring can refuse it against the pull request head", async () => {
    const randomCommit = sessionBytes([header({ endCommit: "0123456789abcdef0123456789abcdef01234567" }), { kind: "assistant" }, { kind: "tool_call" }]);
    expect(await structure(randomCommit)).toEqual({
      reason: "session_export",
      endCommit: "0123456789abcdef0123456789abcdef01234567",
      startedAt: "2026-12-06T11:00:00.000Z",
      endedAt: "2026-12-06T11:59:00.000Z",
    });
    const nullCommit = sessionBytes([header({ endCommit: null }), { kind: "assistant" }, { kind: "tool_call" }]);
    expect((await structure(nullCommit)).reason).toBe("missing_commit");
  });

  it("a record that is not a session export records no binding fields", async () => {
    const notSession = sessionBytes([{ role: "user", text: "not a session record" }]);
    expect(await structure(notSession)).toEqual({ reason: "not_session_export", endCommit: null, startedAt: null, endedAt: null });
  });

  it("provider/model/client are compared only to the run's self-declared fields, and the recorded window is the header's own", async () => {
    const mismatched = sessionBytes([header({ provider: "someone-else" }), { kind: "assistant" }, { kind: "tool_call" }]);
    expect((await structure(mismatched)).reason).toBe("identity_mismatch");
    const selfDeclared = sessionBytes([header(), { kind: "assistant" }, { kind: "tool_call" }]);
    expect(await structure(selfDeclared)).toEqual({
      reason: "session_export",
      endCommit: "f".repeat(40),
      startedAt: "2026-12-06T11:00:00.000Z",
      endedAt: "2026-12-06T11:59:00.000Z",
    });
  });
});

describe("trace-doubling eligibility at the SQL layer (H-1 regression)", () => {
  const memory = openMemoryD1(readMigrations());
  const db = memory.database;
  afterAll(() => memory.close());

  const member = { githubId: "7101", login: "trace-author" };
  const at = (minute: number) => `2026-12-06T12:${String(minute).padStart(2, "0")}:00.000Z`;

  const insertRun = async (runId: string, digest: string, finalizedMinute: number, bound: boolean) => {
    await db.prepare(
      "INSERT INTO trace_runs (id, client_run_id, github_user_id, github_login, project_id, repository, project_policy_revision, provider, model, client, client_version, state, trace_sha256, created_at, finalized_at, create_idempotency_key, terms_version) VALUES (?, ?, ?, ?, 'relay', 'victim-org/victim-repo', 'rev-1', ?, ?, ?, '9.9.9', 'finalized', ?, ?, ?, ?, 'private-trace-v4')",
    ).bind(runId, `client-${runId}`, member.githubId, member.login, forgedRun.provider, forgedRun.model, forgedRun.client, digest, at(finalizedMinute - 5), at(finalizedMinute), `create-${runId}`).run();
    await db.prepare(
      "INSERT INTO run_progress_events (id, run_id, github_user_id, kind, occurred_at, source, github_object_id, github_url, head_sha, created_at, idempotency_key) VALUES (?, ?, ?, 'pull_request_opened', ?, 'agent', ?, ?, NULL, ?, ?)",
    ).bind(`event-${runId}`, runId, member.githubId, at(finalizedMinute - 4), `PR_forged_${runId}`, `https://github.com/victim-org/victim-repo/pull/${runId}`, at(finalizedMinute - 4), `event-key-${runId}`).run();
    await db.prepare(
      "INSERT INTO trace_qualifications (run_id, github_user_id, trace_sha256, validator_version, outcome, reason, at, end_commit, session_started_at, session_ended_at) VALUES (?, ?, ?, 'slop-trace-structure-3', 'qualified', 'session_export', ?, ?, ?, ?)",
    ).bind(runId, member.githubId, digest, at(finalizedMinute), bound ? "f".repeat(40) : null, bound ? at(finalizedMinute - 3) : null, bound ? at(finalizedMinute - 1) : null).run();
  };

  const doublingOf = async (runId: string) => {
    const statement = sql`SELECT ${doublingSql} AS doubling FROM trace_runs run ${checkedJoin} WHERE run.id = ${runId}`;
    const found = (await db.prepare(statement.text).bind(...statement.params).all()).results[0] as { doubling: string } | undefined;
    return found?.doubling;
  };

  const listedDoublingOf = async (runId: string) => {
    const statement = sql`SELECT ${listedDoublingSql} AS doubling FROM trace_runs run ${checkedJoin} WHERE run.id = ${runId}`;
    const found = (await db.prepare(statement.text).bind(...statement.params).all()).results[0] as { doubling: string } | undefined;
    return found?.doubling;
  };

  const bindingOf = async (runId: string) => {
    const found = (await db.prepare("SELECT end_commit, session_started_at, session_ended_at FROM trace_qualifications WHERE run_id = ?").bind(runId).all()).results[0] as
      { end_commit: string | null; session_started_at: string | null; session_ended_at: string | null } | undefined;
    return found;
  };

  const insertOutcome = async (runId: string, outcome: "merged" | "closed" | "reopened", minute: number, delivery: string) => {
    await db.prepare(
      "INSERT INTO trace_pull_request_outcomes (run_id, github_user_id, pull_request_node_id, outcome, occurred_at, merge_commit_sha, delivery_id, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ).bind(runId, member.githubId, `PR_forged_${runId}`, outcome, at(minute), outcome === "merged" ? "d".repeat(40) : null, delivery, at(minute)).run();
  };

  it("a closed pull request leaves its trace outside the listed qualifying total while its structural eligibility stays, and a merged or reopened one stays eligible", async () => {
    const closedDigest = digestOf(sessionBytes([header({ endCommit: "a".repeat(40) }), { kind: "assistant" }, { kind: "tool_call" }]));
    const mergedDigest = digestOf(sessionBytes([header({ endCommit: "b".repeat(40) }), { kind: "assistant" }, { kind: "tool_call" }]));
    const reopenedDigest = digestOf(sessionBytes([header({ endCommit: "c".repeat(40) }), { kind: "assistant" }, { kind: "tool_call" }]));
    const stuckDigest = digestOf(sessionBytes([header({ endCommit: "d".repeat(40) }), { kind: "assistant" }, { kind: "tool_call" }]));
    await insertRun("forged-closed", closedDigest, 10, true);
    await insertRun("forged-merged", mergedDigest, 20, true);
    await insertRun("forged-reopened", reopenedDigest, 30, true);
    await insertRun("forged-closed-after-merge", stuckDigest, 40, true);
    await insertOutcome("forged-closed", "closed", 50, "delivery-closed");
    await insertOutcome("forged-merged", "merged", 50, "delivery-merged");
    await insertOutcome("forged-reopened", "closed", 50, "delivery-reopened-closed");
    await insertOutcome("forged-reopened", "reopened", 51, "delivery-reopened");
    await insertOutcome("forged-closed-after-merge", "merged", 50, "delivery-stuck-merged");
    await insertOutcome("forged-closed-after-merge", "closed", 51, "delivery-stuck-closed");
    expect(await doublingOf("forged-closed")).toBe("eligible");
    expect(await listedDoublingOf("forged-closed")).toBe("pull_request_closed");
    expect(await listedDoublingOf("forged-merged")).toBe("eligible");
    expect(await listedDoublingOf("forged-reopened")).toBe("eligible");
    expect(await listedDoublingOf("forged-closed-after-merge")).toBe("eligible");
  });

  it("the qualification row carries the binding fields the feed publishes; a legacy row carries none", async () => {
    const mutated = sessionBytes([header(), { kind: "assistant", text: "invented work!" }, { kind: "tool_call", tool: "Bash", args: { command: "echo never ran" } }]);
    const firstDigest = digestOf(fabricated);
    const mutatedDigest = digestOf(mutated);
    await insertRun("forged-one", firstDigest, 10, true);
    await insertRun("forged-two", mutatedDigest, 20, true);
    await insertRun("forged-three", firstDigest, 30, true);
    await insertRun("legacy-one", digestOf(sessionBytes([header({ endCommit: "e".repeat(40) }), { kind: "assistant" }, { kind: "tool_call" }])), 40, false);
    expect(await bindingOf("forged-one")).toEqual({ end_commit: "f".repeat(40), session_started_at: at(7), session_ended_at: at(9) });
    expect(await bindingOf("legacy-one")).toEqual({ end_commit: null, session_started_at: null, session_ended_at: null });
    expect(await doublingOf("forged-one")).toBe("eligible");
    expect(await doublingOf("forged-two")).toBe("eligible");
    expect(await doublingOf("forged-three")).toBe("duplicate_trace");
    expect(await doublingOf("legacy-one")).toBe("eligible");
  });
});
