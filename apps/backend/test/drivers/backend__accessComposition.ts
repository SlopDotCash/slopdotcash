// spec/backend/accessComposition.md, "Story: A ban refuses new participation and keeps existing rights"; spec/backend/accessComposition.md, "Story: A project restriction closes new case work and keeps existing cases moving"
import { Cause, Effect, Exit, Layer, ManagedRuntime } from "effect";
import { webCrypto } from "@repo/platform/crypto";
import { D1, d1, sql } from "@repo/platform/d1";
import { rolesFrom } from "@repo/platform/roles";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { readMigrations } from "@repo/platform/testing/paths";
import { AccessJournal, type AccountRecord } from "@repo/ports/security";
import type { Driver, Options } from "../../gen/backend__accessComposition.conformance.ts";
import type { BanStart, Composed, Event, KeptUse, ScoreEvent, Write } from "../../gen/backend__accessComposition.ts";
import type { Access, Event as AccessEvent } from "../../gen/backend__access.ts";
import { activeBans, admitted, historyOf, loadAccess, restrictionStateOf, send } from "../../src/access/store.vibe";
import { openProjectAppeals } from "../../src/projects/enforcement/reducers.vibe";

const memory = openMemoryD1(readMigrations());
const db = memory.database;

const journalColumns = sql`e.rowid AS row, e.id, e.project_id, e.sequence, e.action, e.state_after, e.appeal_after, e.reason, e.evidence_reference, e.repository_github_id, e.repository_keys, e.actor_github_id, e.actor_github_login, e.system_issuer, e.actor_role, e.decision_source, e.before_revision, e.before_manifest_sha256, e.after_revision, e.after_manifest_sha256, e.result, e.created_at, r.assessment_id AS review_assessment_id, r.malicious_assessment_ids AS review_malicious_assessment_ids`;
const repositoryOf = sql`COALESCE((SELECT latest.repository_github_id FROM project_enforcements latest WHERE latest.project_id = p.id ORDER BY latest.sequence DESC LIMIT 1), CAST(json_extract(p.manifest, '$.authority.repositoryId') AS TEXT))`;
const keysOf = sql`COALESCE((SELECT latest.repository_keys FROM project_enforcements latest WHERE latest.project_id = p.id ORDER BY latest.sequence DESC LIMIT 1), json_array(json_extract(p.manifest, '$.repositories[0].id')))`;
const nextSequenceOf = sql`(SELECT COALESCE(MAX(sequence), 0) + 1 FROM project_enforcements WHERE project_id = p.id)`;

interface Written {
  readonly id: string;
  readonly projectId: string;
  readonly action: string;
  readonly stateAfter: string;
  readonly appealAfter: string;
  readonly actor: { readonly githubId: string; readonly login: string } | null;
  readonly role: string;
  readonly source: string;
  readonly issuer: string | null;
  readonly at: string;
}

const written = (record: Written) => sql`INSERT INTO project_enforcements (id, project_id, sequence, action, state_after, appeal_after, reason, evidence_reference, repository_github_id, repository_keys, actor_github_id, actor_github_login, system_issuer, actor_role, decision_source, before_revision, before_manifest_sha256, after_revision, after_manifest_sha256, result, created_at)
  SELECT ${record.id}, p.id, ${nextSequenceOf}, ${record.action}, ${record.stateAfter}, ${record.appealAfter}, 'Driven by access composition driver', 'driver', ${repositoryOf}, ${keysOf}, ${record.actor?.githubId ?? null}, ${record.actor?.login ?? null}, ${record.issuer}, ${record.role}, ${record.source}, p.revision, p.manifest_sha256, NULL, NULL, 'no_revision_needed', ${record.at} FROM projects p WHERE p.id = ${record.projectId}`;

const journalOverD1 = Layer.succeed(AccessJournal, {
  rows: () => Effect.succeed(sql`SELECT ${journalColumns} FROM project_enforcements e LEFT JOIN project_vetting_reinstatements r ON r.enforcement_id = e.id ORDER BY e.rowid`),
  version: () => Effect.succeed(sql`(SELECT COALESCE(MAX(rowid), 0) FROM project_enforcements)`),
  recordAt: (projectId: string, sequence: number) => Effect.succeed(sql`SELECT id FROM project_enforcements WHERE project_id = ${projectId} AND sequence = ${sequence}`),
  append: (record: AccountRecord) => Effect.succeed([
    written({ id: record.id, projectId: record.projectId, action: record.action, stateAfter: record.stateAfter, appealAfter: record.appealAfter, actor: record.actor, role: record.role, source: record.role === "banned-account" ? "account-request" : "admin-panel", issuer: null, at: record.at }),
  ]),
});

const scheduler = -4;
const accessRefusals = new Set(["Rejected", "NotAnEvent", "DecisionNotNext", "AccountDecisionUnrecordable"]);
const moderators = new Set([18633264, 202660855]);
const moderatorIds = [...moderators].join(",");
const vettingIssuer = JSON.stringify({ kind: "vetting-service", keySha256: "c".repeat(64), assessmentId: "driver-assessment", policyVersion: "1", rule: "confirmed-malicious" });

const runtime = ManagedRuntime.make(Layer.mergeAll(
  d1(db),
  webCrypto,
  journalOverD1,
  Layer.orDie(rolesFrom({ ADMIN_GITHUB_IDS: moderatorIds, PROJECT_MODERATOR_GITHUB_IDS: moderatorIds })),
));

let now = 0;
let syntheticRecord = 0;
const projects = new Map<number, { readonly id: string; readonly row: number }>();
const decisions = new Map<number, number>();
let banStarts: BanStart[] = [];
let pending: Write[] = [];
let committed: Write[] = [];
let refused: Write[] = [];
let kept: KeptUse[] = [];
let events: ScoreEvent[] = [];

const exec = (statement: ReturnType<typeof sql>) => runtime.runPromise(Effect.gen(function* () {
  const database = yield* D1;
  return yield* database.all(statement);
}));

function projectIdOf(row: number): string {
  return [...projects.values()].find((project) => project.row === row)?.id ?? "";
}

async function projectOf(model: number): Promise<number> {
  if (model <= 0) return model;
  const known = projects.get(model);
  if (known !== undefined) return known.row;
  const id = `access-comp-p${model}`;
  const manifest = JSON.stringify({ id, status: "paused", listingTier: "community", authority: { repositoryId: String(4_100_000 + model) }, repositories: [{ id: `driver/${id}` }] });
  const digest = "0".repeat(63) + String(model % 10);
  const at = new Date(0).toISOString();
  await exec(sql`INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, actor_github_id, actor_github_login, created_at) VALUES (${id}, 1, ${manifest}, ${digest}, 'Created by driver', NULL, NULL, ${at})`);
  await exec(sql`INSERT INTO projects (id, status, revision, manifest, manifest_sha256, created_at, updated_at) VALUES (${id}, 'paused', 1, ${manifest}, ${digest}, ${at}, ${at})`);
  const [found] = await exec(sql`SELECT rowid AS row FROM projects WHERE id = ${id}`);
  const row = Number(found?.row);
  projects.set(model, { id, row });
  return row;
}

async function decisionOf(model: number): Promise<number> {
  if (model <= 0) return model;
  const known = decisions.get(model);
  if (known !== undefined) return known;
  return (await runtime.runPromise(loadAccess())).nextDecision;
}

async function syncProjectRequest(projectRow: number, wantedOpen: boolean) {
  const projectId = projectIdOf(projectRow);
  if (projectId === "") return;
  const loaded = await runtime.runPromise(loadAccess());
  const state = restrictionStateOf(loaded, projectId);
  if (state === "clear") return;
  const open = openProjectAppeals(historyOf(loaded, projectId), false, 0).length > 0;
  if (open === wantedOpen) return;
  syntheticRecord += 1;
  const at = new Date(now * 1000).toISOString();
  if (wantedOpen) {
    await exec(written({ id: `enf_comp_req_${syntheticRecord}`, projectId, action: "request_reinstatement", stateAfter: state, appealAfter: "requested", actor: { githubId: "999", login: "project-steward" }, role: "project-steward", source: "owner-request", issuer: null, at }));
  } else {
    await exec(written({ id: `enf_comp_den_${syntheticRecord}`, projectId, action: "deny_reinstatement", stateAfter: state, appealAfter: "denied", actor: { githubId: "18633264", login: "member-18633264" }, role: "project-moderator", source: "admin-panel", issuer: null, at }));
  }
}

async function settleAccess<A>(effect: Effect.Effect<A, unknown, ManagedRuntime.ManagedRuntime.Services<typeof runtime>>): Promise<"accepted" | "refused"> {
  const exit = await runtime.runPromiseExit(effect);
  if (Exit.isSuccess(exit)) return "accepted";
  const error = Cause.squash(exit.cause);
  const tag = typeof error === "object" && error !== null && "_tag" in error && typeof error._tag === "string" ? error._tag : "";
  if (accessRefusals.has(tag)) return "refused";
  throw error;
}

const context = (by: number) => ({
  actor: { githubId: String(by), login: `member-${by}` },
  reason: "Driven by access composition driver",
  evidenceReference: "driver",
  moderators: [...moderators].map(String),
});

async function isUnbanned(actor: number): Promise<boolean> {
  const loaded = await runtime.runPromise(loadAccess());
  return !activeBans(loaded).some((ban) => ban.githubId === String(actor));
}

async function dispatchAccess(event: AccessEvent, by: number): Promise<"accepted" | "refused"> {
  const at = new Date(now * 1000).toISOString();
  if (event.type === "recordVettingBan") {
    const project = await projectOf(event.project);
    const decision = await decisionOf(event.decision);
    const real: AccessEvent = { ...event, project, decision };
    const result = await settleAccess(Effect.gen(function* () {
      yield* admitted(real, by);
      const database = yield* D1;
      const record: Written = { id: `enf_comp_${decision}`, projectId: projectIdOf(project), action: "ban", stateAfter: "banned", appealAfter: "none", actor: null, role: "vetting-service", source: "standing-rule", issuer: vettingIssuer, at };
      yield* database.batch([written(record)]);
    }));
    if (result === "accepted" && event.decision > 0) decisions.set(event.decision, decision);
    return result;
  }
  if (event.type === "decideProjectBan") {
    const project = await projectOf(event.project);
    const decision = await decisionOf(event.decision);
    const real: AccessEvent = { ...event, project, decision };
    const result = await settleAccess(Effect.gen(function* () {
      yield* admitted(real, by);
      const database = yield* D1;
      const record: Written = { id: `enf_comp_${decision}`, projectId: projectIdOf(project), action: "ban", stateAfter: "banned", appealAfter: "none", actor: { githubId: String(by), login: `member-${by}` }, role: "project-moderator", source: "admin-panel", issuer: null, at };
      const bans = [...new Set(event.accounts)].map((target) => sql`INSERT INTO project_maintainer_bans (enforcement_id, github_id, github_login) VALUES (${record.id}, ${String(target)}, ${`account-${target}`})`);
      yield* database.batch([written(record), ...bans]);
    }));
    if (result === "accepted") {
      if (event.decision > 0) decisions.set(event.decision, decision);
      banStarts = [...banStarts, ...event.accounts.map((target) => ({ enforcement: event.decision, target, at: now }))];
    }
    return result;
  }
  if (event.type === "appeal") {
    const project = await projectOf(event.project);
    return settleAccess(send({ ...event, project }, by, context(by)));
  }
  if (event.type === "denyAppeal") {
    const project = await projectOf(event.project);
    await syncProjectRequest(project, event.projectRequest === "ProjectRequestOpen");
    const decision = await decisionOf(event.decision);
    const result = await settleAccess(send({ ...event, project, decision }, by, context(by)));
    if (result === "accepted" && event.decision > 0) decisions.set(event.decision, decision);
    return result;
  }
  if (event.type === "reinstateAccounts") {
    const project = await projectOf(event.project);
    await syncProjectRequest(project, event.projectRequest === "ProjectRequestOpen");
    const decision = await decisionOf(event.decision);
    const result = await settleAccess(send({ ...event, project, decision }, by, context(by)));
    if (result === "accepted" && event.decision > 0) decisions.set(event.decision, decision);
    return result;
  }
  return "refused";
}

async function dispatch(event: Event, by: number): Promise<"accepted" | "refused"> {
  switch (event.type) {
    case "begin": {
      if (by <= 0 || pending.some((w) => w.gate === event.gate && w.actor === by)) return "refused";
      if (!(await isUnbanned(by))) return "refused";
      pending = [...pending, { gate: event.gate, actor: by, at: now }];
      return "accepted";
    }
    case "commit": {
      if (!pending.some((w) => w.gate === event.gate && w.actor === by)) return "refused";
      pending = pending.filter((w) => !(w.gate === event.gate && w.actor === by));
      const write: Write = { gate: event.gate, actor: by, at: now };
      if (await isUnbanned(by)) committed = [...committed, write];
      else refused = [...refused, write];
      return "accepted";
    }
    case "useKept": {
      if (by <= 0) return "refused";
      kept = [...kept, { kept: event.kept, actor: by }];
      return "accepted";
    }
    case "recordVettingBan":
    case "decideProjectBan":
    case "appeal":
    case "denyAppeal":
    case "reinstateAccounts":
      return dispatchAccess(event, by);
    case "advanceTime": {
      if (by !== scheduler || event.at <= now) return "refused";
      now = event.at;
      return "accepted";
    }
    case "observeEvent": {
      if (by !== scheduler || event.actor <= 0) return "refused";
      events = [...events, { actor: event.actor, at: now }];
      return "accepted";
    }
  }
}

async function observeAccess(): Promise<Access> {
  const { state } = await runtime.runPromise(loadAccess());
  const byRow = new Map([...projects].map(([model, project]) => [project.row, model]));
  const back = new Map([...decisions].map(([model, real]) => [real, model]));
  const ours = (project: number) => byRow.has(project);
  const decision = (real: number) => back.get(real) ?? real;
  const rows = new Set([...projects.values()].map((project) => project.row));
  const appealIds = new Map(state.appeals.filter((appeal) => rows.has(appeal.project)).map((appeal, index) => [appeal.id, index + 1]));
  const bans = state.bans.filter((ban) => ours(ban.project));
  const releases = state.releases.filter((release) => bans.some((ban) => ban.enforcement === release.enforcement));
  return {
    moderators: state.moderators,
    enforcements: state.enforcements.filter((entry) => ours(entry.project)).map((entry) => ({ ...entry, id: decision(entry.id), project: byRow.get(entry.project) ?? 0 })),
    bans: bans.map((ban) => ({ enforcement: decision(ban.enforcement), project: byRow.get(ban.project) ?? 0, target: ban.target, decidedBy: ban.decidedBy })),
    releases: releases.map((release) => ({ decision: decision(release.decision), enforcement: decision(release.enforcement), target: release.target, decidedBy: release.decidedBy })),
    appeals: state.appeals.filter((appeal) => appealIds.has(appeal.id)).map((appeal) => ({ ...appeal, id: appealIds.get(appeal.id) ?? 0, project: byRow.get(appeal.project) ?? 0 })),
    awards: [],
    decisions: state.decisions.filter((real) => back.has(real) || state.enforcements.some((entry) => entry.id === real && ours(entry.project))).map(decision),
    lastAppeal: appealIds.size,
  };
}

async function observe(): Promise<Composed> {
  return {
    access: await observeAccess(),
    now,
    banStarts: [...banStarts],
    pending: [...pending],
    committed: [...committed],
    refused: [...refused],
    kept: [...kept],
    events: [...events],
  };
}

export const driver: Driver & AsyncDisposable = {
  reset: () => {
    memory.reset();
    now = 0;
    syntheticRecord = 0;
    projects.clear();
    decisions.clear();
    banStarts = [];
    pending = [];
    committed = [];
    refused = [];
    kept = [];
    events = [];
  },
  dispatch: (_key, event: Event, by) => dispatch(event, Number(by)),
  observe: () => observe(),
  [Symbol.asyncDispose]: async () => {
    await runtime.dispose();
    memory.close();
  },
};

export const options: Options = { keys: ["accessComposition"], walks: 6, steps: 14 };
