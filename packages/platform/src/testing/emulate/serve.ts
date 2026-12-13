// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"; spec/slopbot/review.md, "Each call is recorded free, and only a Surplus spending denial blocks the route"; spec/slopbot/webhookDelivery.md, "Bounded bytes and strict object decoding are required"
import { createHash, generateKeyPairSync } from "node:crypto";
import { existsSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Effect } from "effect";
import { Request as WorkerRequest, Response as WorkerResponse } from "miniflare";
import {
  CORS_HEADERS,
  type ParsedRequest,
  type WrappedEmulateService,
  asRecord,
  asString,
  createEmulatorServer,
  sendJson,
} from "vibestack/emulate";
import { type Handler, type StartedWorker, bundle, database, migrate, scheduled, startWorker } from "../../testing.ts";
import { type GitHubFake, githubFake } from "../github.ts";
import { signedDelivery } from "../github/webhooks.ts";
import { migrationsDir, repoRoot } from "../paths.ts";
import { type ProviderAnswer, type ProviderCall, type ProviderFake, type ProviderUsage, providerFake } from "../providers.ts";
import { asFetch } from "../quotes.ts";
import {
  type LocalMergeVerifier,
  type LocalNotifyRecorder,
  createLocalMergeVerifier,
  createLocalNotifyRecorder,
} from "./mergeVerifier.ts";

export type StandaloneEmulatorName = "github" | "githubusercontent" | "orbio" | "surplusintelligence" | "slopbot";

export interface StandaloneEmulatorOptions {
  readonly service: StandaloneEmulatorName;
  readonly port?: number;
  readonly host?: string;
  readonly webhookSecret?: string;
  readonly operatorToken?: string;
}

const DEFAULT_WEBHOOK_SECRET = "local-dev-slopbot-webhook-secret";
const DEFAULT_OPERATOR_TOKEN = "local-dev-operator-token-0123456789";

let cachedSlopbotScript: Promise<string> | undefined;

function resolveSlopbotScript(): Promise<string> {
  const distScript = join(repoRoot, "apps/slopbot/dist/slopbot.js");
  if (existsSync(distScript)) return Promise.resolve(distScript);
  cachedSlopbotScript ??= bundle(join(repoRoot, "apps/slopbot"), { entry: "slopbot" });
  return cachedSlopbotScript;
}

function rebasedUrl(pathname: string, search: string, targetOrigin: string): URL {
  const url = new URL(targetOrigin);
  url.pathname = pathname;
  url.search = search;
  return url;
}

function toWebRequest(parsed: ParsedRequest, targetOrigin: string, rewritePathname?: (pathname: string) => string): Request {
  const pathname = rewritePathname ? rewritePathname(parsed.pathname) : parsed.pathname;
  const nextUrl = rebasedUrl(pathname, parsed.url.search, targetOrigin);
  const headers = new Headers();
  for (const [k, v] of Object.entries(parsed.headers)) {
    const lower = k.toLowerCase();
    if (lower === "host" || lower === "content-length" || lower === "x-emulate-origin" || lower === "x-emulate-host") continue;
    headers.set(k, v);
  }
  const hasBody = parsed.method !== "GET" && parsed.method !== "HEAD" && parsed.rawBytes.byteLength > 0;
  return new Request(nextUrl.toString(), {
    method: parsed.method,
    headers,
    ...(hasBody ? { body: new Uint8Array(parsed.rawBytes) } : {}),
  });
}

function toWorkerRequest(parsed: ParsedRequest, targetOrigin: string): WorkerRequest {
  const nextUrl = rebasedUrl(parsed.pathname, parsed.url.search, targetOrigin);
  const headers: Array<[string, string]> = [];
  for (const [k, v] of Object.entries(parsed.headers)) {
    const lower = k.toLowerCase();
    if (lower === "host" || lower === "content-length" || lower === "x-emulate-origin" || lower === "x-emulate-host") continue;
    headers.push([k, v]);
  }
  const hasBody = parsed.method !== "GET" && parsed.method !== "HEAD" && parsed.rawBytes.byteLength > 0;
  return new WorkerRequest(nextUrl.toString(), {
    method: parsed.method,
    headers,
    ...(hasBody ? { body: new Uint8Array(parsed.rawBytes) } : {}),
  });
}

async function writeFetchResponse(fetchRes: Response | WorkerResponse, outgoing: ServerResponse): Promise<void> {
  if (outgoing.writableEnded || outgoing.destroyed) return;
  const headers: Record<string, string | string[]> = { ...CORS_HEADERS };
  const setCookies = typeof fetchRes.headers.getSetCookie === "function" ? fetchRes.headers.getSetCookie() : [];
  fetchRes.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (lower === "transfer-encoding" || lower === "set-cookie") return;
    headers[lower] = value;
  });
  if (setCookies.length > 0) headers["set-cookie"] = setCookies;
  if (fetchRes.status === 204 || fetchRes.status === 304 || fetchRes.body === null) {
    outgoing.writeHead(fetchRes.status, headers);
    outgoing.end();
    return;
  }
  const bytes = Buffer.from(await fetchRes.arrayBuffer());
  outgoing.writeHead(fetchRes.status, headers);
  outgoing.end(bytes);
}

function githubOriginFor(service: StandaloneEmulatorName, parsed: ParsedRequest): string {
  const explicit = parsed.headers["x-emulate-origin"];
  if (explicit) return explicit;
  if (service === "githubusercontent") return "https://raw.githubusercontent.com";
  if (parsed.pathname.startsWith("/login/oauth/")) return "https://github.com";
  if (parsed.pathname.startsWith("/__raw/")) return "https://raw.githubusercontent.com";
  return "https://api.github.com";
}

function providerOriginFor(service: StandaloneEmulatorName, parsed: ParsedRequest): string {
  const explicit = parsed.headers["x-emulate-origin"];
  if (explicit) return explicit;
  if (service === "surplusintelligence") return "https://api.surplusintelligence.ai";
  return parsed.pathname.endsWith("/anthropic/v1/messages") || parsed.pathname.endsWith("/v1/responses")
    ? "https://api.surplusintelligence.ai"
    : "https://api.orbio.so";
}

function isProviderPath(pathname: string): boolean {
  return pathname.endsWith("/v1/messages") || pathname.endsWith("/anthropic/v1/messages") || pathname.endsWith("/v1/responses");
}

function isSlopbotWorkerPath(pathname: string): boolean {
  if (isProviderPath(pathname)) return false;
  return (
    pathname === "/health" ||
    pathname === "/github/webhook" ||
    pathname === "/v1/points-disputes" ||
    pathname.startsWith("/api/v1/")
  );
}

function stringMap(value: unknown): Readonly<Record<string, string>> | undefined {
  const rec = asRecord(value);
  if (rec === undefined) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(rec)) {
    if (typeof v === "string") out[k] = v;
  }
  return out;
}

function nullableStringMap(value: unknown): Readonly<Record<string, string | null>> | undefined {
  const rec = asRecord(value);
  if (rec === undefined) return undefined;
  const out: Record<string, string | null> = {};
  for (const [k, v] of Object.entries(rec)) {
    if (typeof v === "string" || v === null) out[k] = v;
  }
  return out;
}

function seedGithubWorld(active: GitHubFake, body: unknown) {
  const rec = asRecord(body) ?? {};
  const { world } = active;
  let users = 0;
  let repos = 0;
  let installations = 0;
  let pulls = 0;
  const tokens: Record<string, string> = {};

  if (Array.isArray(rec.users)) {
    for (const raw of rec.users) {
      const u = asRecord(raw);
      if (u === undefined || typeof u.id !== "number" || typeof u.login !== "string") continue;
      if (world.accountById(u.id) === undefined && world.findAccount(u.login) === undefined) {
        const type = u.type === "Bot" ? "Bot" : "User";
        world.addUser({ id: u.id, login: u.login, type, ...(typeof u.nodeId === "string" ? { nodeId: u.nodeId } : {}) });
        users += 1;
      }
      tokens[u.login] = active.tokens.user(u.login);
    }
  }
  if (Array.isArray(rec.orgs)) {
    for (const raw of rec.orgs) {
      const o = asRecord(raw);
      if (o === undefined || typeof o.id !== "number" || typeof o.login !== "string") continue;
      if (world.accountById(o.id) === undefined && world.findAccount(o.login) === undefined) {
        world.addOrg({ id: o.id, login: o.login, ...(typeof o.nodeId === "string" ? { nodeId: o.nodeId } : {}) });
        users += 1;
      }
    }
  }
  if (Array.isArray(rec.repos)) {
    for (const raw of rec.repos) {
      const r = asRecord(raw);
      if (r === undefined || typeof r.id !== "number" || typeof r.owner !== "string" || typeof r.name !== "string") continue;
      const files = stringMap(r.files);
      const symlinks = stringMap(r.symlinks);
      if (world.findRepo(`${r.owner}/${r.name}`) === undefined) {
        world.addRepo({
          id: r.id,
          owner: r.owner,
          name: r.name,
          ...(typeof r.private === "boolean" ? { private: r.private } : {}),
          ...(typeof r.fork === "boolean" ? { fork: r.fork } : {}),
          ...(typeof r.defaultBranch === "string" ? { defaultBranch: r.defaultBranch } : {}),
          ...(typeof r.license === "string" ? { license: { spdx: r.license } } : {}),
          ...(files === undefined ? {} : { files }),
          ...(symlinks === undefined ? {} : { symlinks }),
        });
        repos += 1;
      }
    }
  }
  if (Array.isArray(rec.permissions)) {
    for (const raw of rec.permissions) {
      const p = asRecord(raw);
      if (p === undefined || typeof p.repo !== "string" || typeof p.login !== "string" || typeof p.permission !== "string") continue;
      if (p.permission === "admin" || p.permission === "maintain" || p.permission === "write" || p.permission === "triage" || p.permission === "read" || p.permission === "none") {
        world.setPermission(p.repo, p.login, p.permission);
      }
    }
  }
  if (Array.isArray(rec.installations)) {
    for (const raw of rec.installations) {
      const inst = asRecord(raw);
      if (inst === undefined || typeof inst.id !== "number" || typeof inst.account !== "string") continue;
      if (world.installation(inst.id) === undefined) {
        const repositories = inst.repositories === "all"
          ? "all" as const
          : Array.isArray(inst.repositories)
            ? inst.repositories.filter((item): item is string => typeof item === "string")
            : "all" as const;
        const permissions: Record<string, "read" | "write" | "admin"> = { metadata: "read", contents: "read", issues: "write", pull_requests: "write" };
        const rawPerms = asRecord(inst.permissions);
        if (rawPerms !== undefined) {
          for (const [k, v] of Object.entries(rawPerms)) {
            if (v === "read" || v === "write" || v === "admin") permissions[k] = v;
          }
        }
        world.addInstallation({ id: inst.id, account: inst.account, repositories, permissions });
        installations += 1;
      }
    }
  }
  if (Array.isArray(rec.commits)) {
    for (const raw of rec.commits) {
      const c = asRecord(raw);
      if (c === undefined || typeof c.repo !== "string") continue;
      const files = nullableStringMap(c.files);
      const symlinks = nullableStringMap(c.symlinks);
      world.addCommit(c.repo, {
        ...(typeof c.branch === "string" ? { branch: c.branch } : {}),
        ...(typeof c.author === "string" ? { author: c.author } : {}),
        ...(typeof c.message === "string" ? { message: c.message } : {}),
        ...(files === undefined ? {} : { files }),
        ...(symlinks === undefined ? {} : { symlinks }),
      });
    }
  }
  if (Array.isArray(rec.pulls)) {
    for (const raw of rec.pulls) {
      const pr = asRecord(raw);
      if (pr === undefined || typeof pr.repo !== "string" || typeof pr.author !== "string") continue;
      const files = nullableStringMap(pr.files);
      const branch = typeof pr.headRef === "string" ? pr.headRef : `pr-${pulls + 1}`;
      let headSha = typeof pr.headSha === "string" ? pr.headSha : undefined;
      if (headSha === undefined && files !== undefined) {
        headSha = world.addCommit(pr.repo, {
          branch,
          author: pr.author,
          message: typeof pr.title === "string" ? pr.title : `Commit for ${branch}`,
          files,
        });
      }
      world.addPull({
        repo: pr.repo,
        author: pr.author,
        ...(typeof pr.title === "string" ? { title: pr.title } : {}),
        ...(typeof pr.body === "string" ? { body: pr.body } : {}),
        headRef: branch,
        ...(headSha === undefined ? {} : { headSha }),
        ...(typeof pr.draft === "boolean" ? { draft: pr.draft } : {}),
        ...(typeof pr.mergeable === "boolean" ? { mergeable: pr.mergeable } : {}),
        ...(typeof pr.mergeableState === "string" ? { mergeableState: pr.mergeableState } : {}),
      });
      pulls += 1;
    }
  }
  return {
    ok: true,
    seeded: { users, repos, installations, pulls },
    app: { id: active.app.id, slug: active.app.slug, botId: active.app.bot.id, webhookSecret: active.app.webhookSecret },
    tokens,
  };
}

function registerProviderReply(active: ProviderFake, body: unknown): number {
  const rec = asRecord(body) ?? {};
  const matchSub = asString(rec.match);
  const count = typeof rec.count === "number" && Number.isInteger(rec.count) && rec.count > 0 ? Math.min(rec.count, 50) : 1;
  const predicate = matchSub
    ? (call: ProviderCall) => call.messages.some((m) => m.content.includes(matchSub)) || call.system.includes(matchSub)
    : () => true;
  let answer: ProviderAnswer;
  if (typeof rec.failure === "string") {
    const failure = rec.failure;
    if (failure === "spendDenied") {
      answer = {
        failure: "spendDenied",
        ...(typeof rec.resetsAt === "string" ? { resetsAt: rec.resetsAt } : {}),
        ...(rec.status === 200 || rec.status === 400 ? { status: rec.status } : {}),
      };
    } else if (failure === "rateLimited") {
      answer = {
        failure: "rateLimited",
        ...(typeof rec.retryAfterSeconds === "number" ? { retryAfterSeconds: rec.retryAfterSeconds } : {}),
      };
    } else if (failure === "unavailable" || failure === "malformed" || failure === "timeout" || failure === "tooLarge") {
      answer = { failure };
    } else {
      answer = { failure: "unavailable" };
    }
  } else if (asRecord(rec.raw) !== undefined) {
    const raw = asRecord(rec.raw)!;
    answer = {
      raw: {
        status: typeof raw.status === "number" ? raw.status : 200,
        body: raw.body ?? "",
      },
    };
  } else {
    answer = {
      text: typeof rec.text === "string" ? rec.text : JSON.stringify(rec.text ?? {}),
      ...(typeof rec.model === "string" ? { model: rec.model } : {}),
      ...(typeof rec.stopReason === "string" ? { stopReason: rec.stopReason } : {}),
      ...(typeof rec.truncated === "boolean" ? { truncated: rec.truncated } : {}),
    };
  }
  const usageRec = asRecord(rec.usage);
  const usage: ProviderUsage = usageRec === undefined
    ? {}
    : {
        ...(typeof usageRec.input === "number" ? { input: usageRec.input } : {}),
        ...(typeof usageRec.output === "number" ? { output: usageRec.output } : {}),
        ...(typeof usageRec.cacheRead === "number" ? { cacheRead: usageRec.cacheRead } : {}),
        ...(typeof usageRec.cacheWrite === "number" ? { cacheWrite: usageRec.cacheWrite } : {}),
        ...(typeof usageRec.costMicro === "number" ? { costMicro: usageRec.costMicro } : {}),
        ...(typeof usageRec.costHeader === "string" ? { costHeader: usageRec.costHeader } : {}),
      };
  for (let i = 0; i < count; i += 1) active.reply(predicate, answer, usage);
  return count;
}

interface SlopbotRuntime {
  readonly mf: StartedWorker;
  readonly mergeVerifier: LocalMergeVerifier;
  readonly notify: LocalNotifyRecorder;
  dispatch(request: WorkerRequest): Promise<WorkerResponse>;
  runCron(cron?: string): Promise<{ readonly outcome: string; readonly noRetry: boolean }>;
  seedProjects(body: unknown, activeGithub: GitHubFake): Promise<number>;
  counts(): Promise<{ readonly reviews: number; readonly dlq: number; readonly valueRequests: number }>;
  dispose(): Promise<void>;
}

async function bootSlopbotRuntime(params: {
  readonly getGithub: () => GitHubFake;
  readonly getProviders: () => ProviderFake;
  readonly operatorToken: string;
}): Promise<SlopbotRuntime> {
  const { getGithub, getProviders, operatorToken } = params;
  const script = await resolveSlopbotScript();
  const mergeVerifier = createLocalMergeVerifier(() => getGithub().world);
  const notify = createLocalNotifyRecorder();
  const app = getGithub().app;

  const outbound: Handler = async (request) => {
    const url = new URL(request.url);
    const rewrittenOrigin =
      url.hostname === "github.emulate.local" || url.hostname === "api.github.com"
        ? "https://api.github.com"
        : url.hostname === "raw.github.emulate.local" || url.hostname === "raw.githubusercontent.com"
          ? "https://raw.githubusercontent.com"
          : url.hostname === "surplus.emulate.local" || url.hostname === "api.surplusintelligence.ai"
            ? "https://api.surplusintelligence.ai"
            : url.hostname === "orbio.emulate.local" || url.hostname === "api.orbio.so"
              ? "https://api.orbio.so"
              : undefined;
    if (rewrittenOrigin === undefined) {
      return new WorkerResponse(`standalone slopbot emulator blocked outbound host ${url.host}`, { status: 599 });
    }
    const nextUrl = rebasedUrl(url.pathname, url.search, rewrittenOrigin);
    const method = request.method.toUpperCase();
    const body = method === "GET" || method === "HEAD" ? undefined : new Uint8Array(await request.arrayBuffer());
    const headers: Array<[string, string]> = [];
    request.headers.forEach((value, key) => {
      if (key.toLowerCase() === "host") return;
      headers.push([key, value]);
    });
    const forwarded = new WorkerRequest(nextUrl.toString(), {
      method,
      headers,
      ...(body === undefined ? {} : { body }),
    });
    if (rewrittenOrigin === "https://api.github.com" || rewrittenOrigin === "https://raw.githubusercontent.com") {
      return getGithub().handler(forwarded);
    }
    return getProviders().handler(forwarded);
  };

  const mf = startWorker({
    script,
    d1: { SLOPBOT_DB: "slop-private" },
    vars: {
      SLOPBOT_APP_ID: app.id,
      SLOPBOT_APP_PRIVATE_KEY: app.privateKeyPem,
      SLOPBOT_APP_USER_ID: String(app.bot.id),
      SLOPBOT_WEBHOOK_SECRET: app.webhookSecret,
      SLOPBOT_CLOSURE_ENABLED: "false",
      SLOPBOT_EVIDENCE_CLOSURE_ENABLED: "true",
      SLOPBOT_RELEASE: "enabled",
      SUBMISSION_FEE_MODE: "live",
      SLOPBOT_ORBIO_FALLBACK: "on",
      SLOPBOT_VALUE_MONTHLY_BUDGET_MICRO_USD: "alerts-only",
      SLOPBOT_VALUE_START_AT: "2026-11-01T00:00:00.000Z",
      SLOPBOT_PRODUCER_REVISION: "a".repeat(40),
      SURPLUS_API_KEY: process.env.SURPLUS_API_KEY?.trim() || "local-dev-surplus-key",
      ORBIO_API_KEY: process.env.ORBIO_API_KEY?.trim() || "local-dev-orbio-key",
      ADMIN_GITHUB_IDS: process.env.ADMIN_GITHUB_IDS?.trim() || "100",
      PROJECT_MODERATOR_GITHUB_IDS: process.env.PROJECT_MODERATOR_GITHUB_IDS?.trim() || "100",
      OPERATOR_FEED_TOKEN: operatorToken,
      GITHUB_API_BASE_URL: "http://github.emulate.local",
      SURPLUS_BASE_URL: "http://surplus.emulate.local",
      ORBIO_BASE_URL: "http://orbio.emulate.local",
    },
    services: {
      SLOP_NOTIFY: notify.handler,
      VALUE_MERGE_VERIFIER: mergeVerifier.serviceBinding,
    },
    workers: {
      MERGE_VERIFIER_SERVICE: mergeVerifier.worker,
    },
    queues: {
      producers: { SLOPBOT_QUEUE: "slopbot-jobs" },
      consumers: {
        "slopbot-jobs": { maxRetries: 5, deadLetterQueue: "slopbot-jobs-dlq" },
        "slopbot-jobs-dlq": { maxRetries: 0 },
      },
    },
    outbound,
  });

  await mf.ready;
  const failed = (await migrate(mf, "SLOPBOT_DB", migrationsDir)).find((entry) => entry.error !== undefined);
  if (failed !== undefined) {
    await mf.dispose();
    throw new Error(`standalone slopbot migration ${failed.file} failed: ${failed.error}`);
  }

  return {
    mf,
    mergeVerifier,
    notify,
    dispatch: (request) => mf.dispatchFetch(request),
    runCron: (cron = "*/5 * * * *") => scheduled(mf, cron),
    seedProjects: async (body, activeGithub) => {
      const rec = asRecord(body) ?? {};
      const db = await database(mf, "SLOPBOT_DB", "worker");
      const at = "2026-11-15T00:00:00.000Z";
      let projectsCount = 0;
      if (Array.isArray(rec.projects)) {
        for (const raw of rec.projects) {
          const p = asRecord(raw);
          if (p === undefined || typeof p.id !== "string" || typeof p.repoPath !== "string") continue;
          const repo = activeGithub.world.findRepo(p.repoPath);
          const repositoryId = typeof p.repositoryId === "number" ? p.repositoryId : repo?.id;
          if (repositoryId === undefined) continue;
          const manifest = typeof p.manifest === "string"
            ? p.manifest
            : JSON.stringify({
                id: p.id,
                status: "active",
                listingTier: "community",
                steward: { github: { actorId: String(repo?.owner.id ?? 100), nodeId: repo?.owner.nodeId ?? "U_owner", login: repo?.owner.login ?? "owner" } },
                authority: { repositoryId: String(repositoryId), repositoryNodeId: repo?.nodeId ?? `R_kgDO${repositoryId.toString(36)}` },
                terms: { repositoryLicense: { state: "verified", spdx: "MIT", url: `https://github.com/${p.repoPath}/blob/main/LICENSE`, commitSha: "a".repeat(40), fileSha256: "b".repeat(64) } },
                repositories: [{ id: p.repoPath, githubUrl: `https://github.com/${p.repoPath}` }],
                reward: { chain: null, fundingState: "unfunded", committedMinor: "0", paymentMode: "points" },
                funding: {},
                slopbot: {},
              });
          const digest = createHash("sha256").update(manifest).digest("hex");
          await db.prepare(
            "INSERT OR IGNORE INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, created_at) VALUES (?, 1, ?, ?, 'Created', ?)",
          ).bind(p.id, manifest, digest, at).run();
          await db.prepare(
            "INSERT OR IGNORE INTO project_revision_kinds (project_id, revision, kind) VALUES (?, 1, 'Created')",
          ).bind(p.id).run();
          await db.prepare(
            "INSERT OR IGNORE INTO projects (id, status, revision, manifest, manifest_sha256, created_at, updated_at) VALUES (?, 'active', 1, ?, ?, ?, ?)",
          ).bind(p.id, manifest, digest, at, at).run();
          await db.prepare(
            "INSERT OR IGNORE INTO project_repositories (repository_key, project_id) VALUES (?, ?)",
          ).bind(p.repoPath, p.id).run();
          projectsCount += 1;
        }
      }
      if (Array.isArray(rec.installations)) {
        for (const raw of rec.installations) {
          const inst = asRecord(raw);
          if (inst === undefined || typeof inst.id !== "number" || typeof inst.account !== "string") continue;
          const account = activeGithub.world.findAccount(inst.account);
          if (account === undefined) continue;
          await db.prepare(
            "INSERT OR IGNORE INTO slopbot_installations (installation_id, account_id, account_login, account_type, created_at, source_updated_at) VALUES (?, ?, ?, ?, ?, 1)",
          ).bind(inst.id, account.id, account.login, account.kind, at).run();
        }
      }
      return projectsCount;
    },
    counts: async () => {
      const db = await database(mf, "SLOPBOT_DB", "worker");
      const countOf = async (table: string) => {
        const result = await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).all();
        const row = result.results[0] as { readonly n?: number } | undefined;
        return Number(row?.n ?? 0);
      };
      return {
        reviews: await countOf("slopbot_reviews"),
        dlq: await countOf("slopbot_dlq_jobs"),
        valueRequests: await countOf("slopbot_value_requests"),
      };
    },
    dispose: () => mf.dispose(),
  };
}

export async function startStandaloneEmulator(options: StandaloneEmulatorOptions): Promise<WrappedEmulateService> {
  const host = options.host ?? "127.0.0.1";
  const port = options.port ?? 0;
  const service = options.service;
  const webhookSecret = options.webhookSecret ?? (process.env.SLOPBOT_WEBHOOK_SECRET?.trim() || DEFAULT_WEBHOOK_SECRET);
  const operatorToken = options.operatorToken ?? (process.env.OPERATOR_FEED_TOKEN?.trim() || DEFAULT_OPERATOR_TOKEN);
  const hasGithub = service === "github" || service === "githubusercontent" || service === "slopbot";
  const hasProviders = service === "orbio" || service === "surplusintelligence" || service === "slopbot";
  const appPrivateKeyPem = service === "slopbot"
    ? generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ format: "pem", type: "pkcs8" }).toString()
    : undefined;

  const makeGithub = () =>
    githubFake({
      webhookSecret,
      ...(appPrivateKeyPem === undefined ? {} : { appPrivateKeyPem }),
    });

  let activeGithub: GitHubFake | undefined = hasGithub ? makeGithub() : undefined;
  let githubFetcher = activeGithub ? asFetch(activeGithub.handler) : undefined;
  let activeProviders: ProviderFake | undefined = hasProviders ? providerFake() : undefined;
  let providerFetcher = activeProviders ? asFetch(activeProviders.handler) : undefined;
  let slopbotRuntime: SlopbotRuntime | undefined = service === "slopbot"
    ? await bootSlopbotRuntime({
        getGithub: () => activeGithub!,
        getProviders: () => activeProviders!,
        operatorToken,
      })
    : undefined;

  const running = await createEmulatorServer<{ readonly service: string; readonly requests: number; readonly operatorToken?: string }>({
    options: { host, port },
    createInitial: () => ({ service, requests: 0, ...(service === "slopbot" ? { operatorToken } : {}) }),
    onReset: () => {
      if (hasGithub) {
        activeGithub = makeGithub();
        githubFetcher = asFetch(activeGithub.handler);
      }
      if (hasProviders) {
        activeProviders = providerFake();
        providerFetcher = asFetch(activeProviders.handler);
      }
      slopbotRuntime?.mergeVerifier.reset();
      slopbotRuntime?.notify.reset();
    },
    onControl: async (req, res) => {
      if (req.pathname === "/__control/seed" && req.method === "POST") {
        if (activeGithub === undefined) {
          sendJson(res, 400, { ok: false, error: `service ${service} does not support GitHub world seeding` });
          return true;
        }
        const result = seedGithubWorld(activeGithub, req.body);
        const projects = slopbotRuntime === undefined ? 0 : await slopbotRuntime.seedProjects(req.body, activeGithub);
        sendJson(res, 200, {
          ...result,
          seeded: { ...result.seeded, projects },
          ...(service === "slopbot" ? { operatorToken } : {}),
        });
        return true;
      }
      if (req.pathname === "/__control/reply" && req.method === "POST") {
        if (activeProviders === undefined) {
          sendJson(res, 400, { ok: false, error: `service ${service} does not support LLM reply scripting` });
          return true;
        }
        const count = registerProviderReply(activeProviders, req.body);
        sendJson(res, 200, { ok: true, scripted: count });
        return true;
      }
      if (req.pathname === "/__control/calls" && req.method === "GET") {
        sendJson(res, 200, {
          ok: true,
          service,
          githubRequests: activeGithub?.requests ?? [],
          providerCalls: activeProviders?.calls ?? [],
          unanswered: activeProviders?.unanswered ?? [],
          unexpected: activeProviders?.unexpected ?? [],
          ...(slopbotRuntime === undefined
            ? {}
            : {
                mergeVerifierCalls: slopbotRuntime.mergeVerifier.calls,
                notifyNotices: slopbotRuntime.notify.notices,
              }),
        });
        return true;
      }
      if (req.pathname === "/__control/webhook" && req.method === "POST") {
        if (activeGithub === undefined) {
          sendJson(res, 400, { ok: false, error: `service ${service} does not support GitHub webhook emission` });
          return true;
        }
        const rec = asRecord(req.body) ?? {};
        const targetUrl = asString(rec.url);
        const event = asString(rec.event);
        const payload = asRecord(rec.payload);
        if (!event || payload === undefined || (!targetUrl && slopbotRuntime === undefined)) {
          sendJson(res, 400, { ok: false, error: "webhook requires event, payload object, and url (optional for slopbot service)" });
          return true;
        }
        const signingApp = typeof rec.secret === "string" && rec.secret !== ""
          ? { ...activeGithub.app, webhookSecret: rec.secret }
          : activeGithub.app;
        const signed = signedDelivery(signingApp, event, payload, {
          url: targetUrl ?? "https://slopbot.local/github/webhook",
          ...(typeof rec.installationId === "number" ? { installationId: rec.installationId } : {}),
          ...(typeof rec.deliveryId === "string" ? { deliveryId: rec.deliveryId } : {}),
        });
        if (!targetUrl && slopbotRuntime !== undefined) {
          const bytes = new Uint8Array(await signed.arrayBuffer());
          const headers: Array<[string, string]> = [];
          signed.headers.forEach((value, key) => headers.push([key, value]));
          const response = await slopbotRuntime.dispatch(
            new WorkerRequest("https://slopbot.local/github/webhook", { method: "POST", headers, body: bytes }),
          );
          sendJson(res, 200, { ok: true, status: response.status, body: await response.text() });
          return true;
        }
        const response = await globalThis.fetch(signed);
        sendJson(res, 200, { ok: true, status: response.status, body: await response.text() });
        return true;
      }
      if (req.pathname === "/__control/cron" && req.method === "POST") {
        if (slopbotRuntime === undefined) {
          sendJson(res, 400, { ok: false, error: `service ${service} does not support cron triggers` });
          return true;
        }
        const rec = asRecord(req.body) ?? {};
        const cron = asString(rec.cron) ?? "*/5 * * * *";
        const result = await slopbotRuntime.runCron(cron);
        sendJson(res, 200, { ok: true, cron, outcome: result.outcome, noRetry: result.noRetry });
        return true;
      }
      if (req.pathname === "/__control/drain" && req.method === "POST") {
        if (slopbotRuntime === undefined) {
          sendJson(res, 400, { ok: false, error: `service ${service} does not support queue drain` });
          return true;
        }
        const rec = asRecord(req.body) ?? {};
        const waitMs = typeof rec.waitMs === "number" && Number.isFinite(rec.waitMs)
          ? Math.max(0, Math.min(rec.waitMs, 5000))
          : 150;
        if (waitMs > 0) await Effect.runPromise(Effect.sleep(`${waitMs} millis`));
        const counts = await slopbotRuntime.counts();
        sendJson(res, 200, { ok: true, ...counts });
        return true;
      }
      if (req.pathname === "/__control/merge-verifier" && req.method === "POST") {
        if (slopbotRuntime === undefined) {
          sendJson(res, 400, { ok: false, error: `service ${service} does not support MergeVerifier RPC` });
          return true;
        }
        const rec = asRecord(req.body) ?? {};
        const method = asString(rec.method) === "recover" ? "recover" : "reconstruct";
        const hostHandler = slopbotRuntime.mergeVerifier.worker.services?.HOST;
        if (typeof hostHandler !== "function") {
          sendJson(res, 500, { ok: false, error: "MergeVerifier HOST handler unavailable" });
          return true;
        }
        const rpcRes = await hostHandler(new WorkerRequest(`http://merge-verifier.internal/${method}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            inputs: Array.isArray(rec.inputs) ? rec.inputs : [],
            ...(Array.isArray(rec.fileRequests) ? { fileRequests: rec.fileRequests } : {}),
            bundleByteLength: typeof rec.bundleByteLength === "number" ? rec.bundleByteLength : 0,
          }),
        }));
        const text = await rpcRes.text();
        sendJson(res, rpcRes.status, rpcRes.ok ? JSON.parse(text) : { ok: false, error: text });
        return true;
      }
      return false;
    },
    onRequest: async (req, res, ctx) => {
      const current = ctx.getState();
      ctx.setState({ ...current, requests: current.requests + 1 });
      if (slopbotRuntime !== undefined && isSlopbotWorkerPath(req.pathname)) {
        const workerReq = toWorkerRequest(req, "https://slopbot.local");
        const workerRes = await slopbotRuntime.dispatch(workerReq);
        await writeFetchResponse(workerRes, res);
        return;
      }
      if (providerFetcher !== undefined && (!hasGithub || isProviderPath(req.pathname))) {
        const webReq = toWebRequest(req, providerOriginFor(service, req));
        const webRes = await providerFetcher(webReq);
        await writeFetchResponse(webRes, res);
        return;
      }
      if (githubFetcher !== undefined) {
        const webReq = toWebRequest(req, githubOriginFor(service, req), (pathname) =>
          pathname.startsWith("/__raw/") ? pathname.slice("/__raw".length) : pathname,
        );
        const webRes = await githubFetcher(webReq);
        await writeFetchResponse(webRes, res);
        return;
      }
      sendJson(res, 404, { error: "not_found" });
    },
  });

  return {
    ...running,
    service,
    stop: async () => {
      await running.stop();
      if (slopbotRuntime !== undefined) {
        const current = slopbotRuntime;
        slopbotRuntime = undefined;
        await current.dispose();
      }
    },
  };
}

const standaloneServices = new Set<StandaloneEmulatorName>(["github", "githubusercontent", "orbio", "surplusintelligence", "slopbot"]);

function parseArgs(argv: readonly string[]): StandaloneEmulatorOptions {
  let service: StandaloneEmulatorName = "github";
  let port = 0;
  let host = "127.0.0.1";
  let webhookSecret: string | undefined;
  let operatorToken: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--service" && next !== undefined && standaloneServices.has(next as StandaloneEmulatorName)) {
      service = next as StandaloneEmulatorName;
      i += 1;
    } else if (arg === "--port" && next !== undefined) {
      port = Number(next) || 0;
      i += 1;
    } else if (arg === "--host" && next !== undefined) {
      host = next;
      i += 1;
    } else if (arg === "--webhook-secret" && next !== undefined) {
      webhookSecret = next;
      i += 1;
    } else if (arg === "--operator-token" && next !== undefined) {
      operatorToken = next;
      i += 1;
    }
  }
  return {
    service,
    port,
    host,
    ...(webhookSecret === undefined ? {} : { webhookSecret }),
    ...(operatorToken === undefined ? {} : { operatorToken }),
  };
}

const invokedDirectly = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  const running = await startStandaloneEmulator(parseArgs(process.argv.slice(2)));
  const stop = async () => {
    await running.stop();
    process.exit(0);
  };
  process.on("SIGINT", () => void stop());
  process.on("SIGTERM", () => void stop());
}
