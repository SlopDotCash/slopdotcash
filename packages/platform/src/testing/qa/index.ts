// spec/app/index.md, "Story: Open a page by its address"; spec/frontend/navigation.md, "Story: Resume an authorized destination after signing in"; spec/operations/notifications.md, "Story: Deliver each attempt once and never resend an uncertain one"
import { execFileSync } from "node:child_process";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { existsSync } from "node:fs";
import { type IncomingMessage, type Server, type ServerResponse, createServer } from "node:http";
import { join } from "node:path";
import { Request as WorkerRequest, Response as WorkerResponse } from "miniflare";
import { createBuilder } from "vite";
import {
  type QaEvidenceBundle,
  type QaOverflowFinding,
  type QaPageLike,
  type QaProbeHandle,
  type QaProbeOptions,
  type StoryFlow,
  OVERFLOW_CHECK_SCRIPT,
  attachQaProbes,
  defineStoryFlow,
  writeEvidenceBundle,
} from "vibestack/qa";
import { type WorkerOptions, bundle, migrate, startWorker } from "../../testing.ts";
import { type CredentialBoundaryRule, type EmulatedBox, type EmulatedBoxOptions, type LocalMergeVerifier, createLocalMergeVerifier, startEmulatedBox } from "../emulate/index.ts";
import { type MailCapture, mailCapture } from "../mail.ts";
import { migrationsDir, repoRoot } from "../paths.ts";

export {
  OVERFLOW_CHECK_SCRIPT,
  type QaEvidenceBundle,
  type QaOverflowFinding,
  type QaPageLike,
  type QaProbeHandle,
  type QaProbeOptions,
  type StoryFlow,
  attachQaProbes,
  defineStoryFlow,
  writeEvidenceBundle,
};

export {
  QA_EXTRA_ROUTES,
  QA_LEGACY_REDIRECTS,
  QA_PRIVATE_ROUTES,
  QA_PUBLIC_ROUTES,
  QA_STATIC_ENDPOINTS,
  QA_VIEWPORTS,
  type QaBrowserPage,
  type QaFlowRunOptions,
  type QaFlowRunResult,
  type QaRouteCase,
  type QaViewport,
  createRouteSweepFlow,
  filterVisibleOverflow,
  runQaStoryFlow,
} from "./flows.ts";

export type QaRoleName = "admin" | "owner" | "contributor" | "reporter";

export interface QaAccount {
  readonly id: number;
  readonly login: string;
  readonly nodeId: string;
}

export interface QaSeededFile {
  readonly path: string;
  readonly bytes: Uint8Array;
}

export interface QaRouteRequestLike {
  url(): string;
  method(): string;
  allHeaders(): Promise<Record<string, string>>;
  postDataBuffer(): Buffer | null;
  isNavigationRequest(): boolean;
}

export interface QaRouteLike {
  request(): QaRouteRequestLike;
  abort(errorCode?: string): Promise<void>;
  fulfill(response: {
    readonly status?: number;
    readonly headers?: Record<string, string>;
    readonly contentType?: string;
    readonly body?: string | Buffer;
  }): Promise<void>;
}

export interface QaBrowserContextLike {
  route(url: string, handler: (route: QaRouteLike) => Promise<void> | void): Promise<unknown>;
  unrouteAll?(options?: { readonly behavior?: "default" | "ignoreErrors" | "wait" }): Promise<void>;
}

export interface BootEmulatedAppOptions {
  readonly box?: EmulatedBoxOptions;
  readonly extraVars?: Readonly<Record<string, string>>;
  readonly seedCanonical?: boolean;
}

export interface EmulatedApp extends AsyncDisposable {
  readonly origin: string;
  readonly siteOrigin: string;
  readonly techOrigin: string;
  readonly identityOrigin: string;
  readonly slopbotOrigin: string;
  readonly box: EmulatedBox;
  readonly mail: MailCapture;
  readonly mergeVerifier: LocalMergeVerifier;
  readonly roles: Readonly<Record<QaRoleName, QaAccount>> & { readonly reader: QaAccount };
  readonly credentials: readonly CredentialBoundaryRule[];
  readonly browserUnexpectedRequests: readonly string[];
  dispatchSite(request: WorkerRequest): Promise<WorkerResponse>;
  dispatchIdentity(request: WorkerRequest): Promise<WorkerResponse>;
  dispatchSlopbot(request: WorkerRequest): Promise<WorkerResponse>;
  querySql<T = Readonly<Record<string, unknown>>>(sql: string, params?: readonly (string | number | null)[]): Promise<readonly T[]>;
  execSql(sql: string, params?: readonly (string | number | null)[]): Promise<void>;
  publishDataFiles(
    files: readonly QaSeededFile[],
    timestamps?: { readonly leaderboardGeneratedAt?: string; readonly profilesGeneratedAt?: string },
  ): Promise<void>;
  scannerRequest(method: "GET" | "POST" | "PUT", path: string, body: string): Promise<{ readonly status: number; readonly body: unknown }>;
  setGitHubConsentUser(login: string): void;
  setAtprotoConsentCode(code: string): void;
  attachBrowserRouting(context: QaBrowserContextLike): Promise<void>;
  runNotifyCron(): Promise<{ readonly outcome: string }>;
  runSlopbotCron(): Promise<{ readonly outcome: string }>;
  /** @throws {Error} */
  assertNoBrowserUnexpectedRequests(): void;
  close(): Promise<void>;
}

interface BuiltArtifacts {
  readonly assets: string;
  readonly siteScript: string;
  readonly notifyScript: string;
  readonly identityScript: string;
  readonly slopbotScript: string;
}

interface D1Handle {
  prepare(text: string): {
    bind(...params: ReadonlyArray<string | number | null>): {
      all<T>(): Promise<{ readonly results: ReadonlyArray<T> }>;
      run(): Promise<unknown>;
    };
  };
}

interface ScheduledWorkerHandle {
  scheduled(options: { readonly cron: string }): Promise<{ readonly outcome: string }>;
}

const SITE_ORIGIN = "https://slop.cash";
const TECH_ORIGIN = "https://slop.tech";
const IDENTITY_ORIGIN = "https://identity.slop.cash";
const SLOPBOT_ORIGIN = "https://slopbot.slop.cash";
const QA_SURPLUS_API_KEY = "qa-surplus-api-key-0000000000000000000000000001";
const QA_ORBIO_API_KEY = "qa-orbio-api-key-000000000000000000000000000001";
const PUBLIC_DATA_TOKEN = "qa-public-data-token-00000000000000000000000001";
const TRACE_AUTH_SECRET = "qa-trace-auth-secret-0000000000000000000000000001";
const X_CLIENT_ID = "qa-x-client-id";
const X_CLIENT_SECRET = "qa-x-client-secret-0000000000000000000000000001";
const IDENTITY_STATE_KEY = "AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE";
const IDENTITY_ASSERTION_KEY = "AgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgI";
const BLUESKY_STORE_KEY = "AwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwM";
const NOTIFY_UNSUBSCRIBE_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const PLACEHOLDER_AVATAR = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#777"/></svg>';

const defaultRoles = {
  admin: { id: 9001, login: "slop-admin", nodeId: "U_slop_admin" },
  owner: { id: 9002, login: "slop-owner", nodeId: "U_slop_owner" },
  contributor: { id: 9003, login: "slop-contributor", nodeId: "U_slop_contributor" },
  reporter: { id: 9004, login: "slop-reporter", nodeId: "U_slop_reporter" },
  reader: { id: 4_000_001, login: "slop-reader", nodeId: "U_slop_reader" },
} as const;

let cachedArtifacts: Promise<BuiltArtifacts> | undefined;

function sha256Hex(value: string | Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

function makeScannerKey() {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const raw = Buffer.from(publicKey.export({ format: "jwk" }).x ?? "", "base64url");
  return { privateKey, configured: raw.toString("base64"), id: sha256Hex(raw) };
}

async function makeBlueskyClientKey(): Promise<string> {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  return JSON.stringify(await crypto.subtle.exportKey("jwk", pair.privateKey));
}

async function resolveArtifacts(): Promise<BuiltArtifacts> {
  const appRoot = join(repoRoot, "apps/app");
  const backendRoot = join(repoRoot, "apps/backend");
  const slopbotRoot = join(repoRoot, "apps/slopbot");

  const distAssets = join(appRoot, "dist");
  const distSite = join(distAssets, "_worker.js");
  const distNotify = join(distAssets, "notify.js");
  const distIdentity = join(backendRoot, "dist/identity.js");
  const distSlopbot = join(slopbotRoot, "dist/slopbot.js");

  const prebuiltReady =
    existsSync(join(distAssets, "index.html")) &&
    existsSync(join(distAssets, "SKILL.md")) &&
    existsSync(distSite) &&
    existsSync(distNotify) &&
    existsSync(distIdentity) &&
    existsSync(distSlopbot);

  if (prebuiltReady) {
    return {
      assets: distAssets,
      siteScript: distSite,
      notifyScript: distNotify,
      identityScript: distIdentity,
      slopbotScript: distSlopbot,
    };
  }

  const outDir = join(appRoot, ".cache/qa-site");
  const prior = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    const builder = await createBuilder({
      root: appRoot,
      configFile: join(appRoot, "vite.config.ts"),
      logLevel: "error",
      mode: "production",
      define: { "process.env.NODE_ENV": '"production"' },
      build: { outDir, emptyOutDir: true, sourcemap: false },
    });
    const client = builder.environments.client;
    if (client === undefined) throw new Error("apps/app has no client build environment");
    await builder.build(client);
  } finally {
    if (prior === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prior;
  }

  execFileSync(
    process.execPath,
    [join(repoRoot, "apps/contributor/dist/programs/main.js"), "site", "--out", outDir],
    { cwd: appRoot, stdio: "inherit" },
  );

  const [siteScript, notifyScript, identityScript, slopbotScript] = await Promise.all([
    existsSync(distSite) ? Promise.resolve(distSite) : bundle(appRoot, { entry: "_worker" }),
    existsSync(distNotify) ? Promise.resolve(distNotify) : bundle(appRoot, { entry: "notify" }),
    existsSync(distIdentity) ? Promise.resolve(distIdentity) : bundle(backendRoot, { entry: "identity" }),
    existsSync(distSlopbot) ? Promise.resolve(distSlopbot) : bundle(slopbotRoot, { entry: "slopbot" }),
  ]);

  return { assets: outDir, siteScript, notifyScript, identityScript, slopbotScript };
}

function getArtifacts(): Promise<BuiltArtifacts> {
  cachedArtifacts ??= resolveArtifacts();
  return cachedArtifacts;
}

function seedEmulators(box: EmulatedBox): void {
  const { world } = box.fakes.github;
  if (world.findAccount("slopdotcash") === undefined) {
    world.addOrg({ id: 7000, login: "slopdotcash", nodeId: "O_slopdotcash" });
  }
  for (const account of Object.values(defaultRoles)) {
    if (world.accountById(account.id) === undefined) {
      world.addUser({ id: account.id, login: account.login, nodeId: account.nodeId });
    }
  }
  const commonFiles = {
    "README.md": "# Slop QA Repository\n\nCanonical fixture repository for offline QA.\n",
    LICENSE: "MIT License\n\nCopyright (c) 2026 Slop\n",
  };
  const repos = [
    { id: 7001, owner: "slopdotcash", name: "charter", description: "Charter canonical funded project." },
    { id: 7002, owner: "slopdotcash", name: "community-lib", description: "Community points-only library." },
    { id: 7003, owner: "slopdotcash", name: "paused-kit", description: "Paused QA kit." },
    { id: 7004, owner: "slopdotcash", name: "fresh-repo", description: "Unregistered repo ready for new project setup." },
    { id: 7005, owner: "slopdotcash", name: "requested-tool", description: "Community requested repository." },
  ] as const;

  for (const repo of repos) {
    world.addRepo({
      id: repo.id,
      owner: repo.owner,
      name: repo.name,
      description: repo.description,
      license: { spdx: "MIT" },
      files: commonFiles,
    });
    world.setPermission(`${repo.owner}/${repo.name}`, defaultRoles.owner.login, "admin");
    world.setPermission(`${repo.owner}/${repo.name}`, defaultRoles.admin.login, "admin");
  }
  world.addInstallation({
    id: 5001,
    account: "slopdotcash",
    repositories: ["slopdotcash/charter", "slopdotcash/community-lib", "slopdotcash/fresh-repo"],
    permissions: { contents: "read", issues: "write", pull_requests: "write" },
  });

  box.servers.xOAuth.registerClient(X_CLIENT_ID, X_CLIENT_SECRET);
  box.servers.xOAuth.seedUser({ id: "4200001", username: "slop_builder", name: "Slop Builder" });
  box.servers.xOAuth.setDefaultUser("4200001");
}

function makeCharterManifest(now: string, repo: { readonly id: number; readonly nodeId: string }) {
  return {
    schemaVersion: "1",
    id: "charter",
    slug: "charter",
    name: "Charter",
    description: "Canonical funded open-source project for offline QA.",
    status: "active",
    listingTier: "featured",
    headline: "Canonical funded open-source project for offline QA.",
    goal: "Maintain verifiable protocol tooling with monthly contributor payouts.",
    links: {
      repository: "https://github.com/slopdotcash/charter",
      website: "https://charter.example.com",
      bluesky: "https://bsky.app/profile/did:plc:ebk3b5xh4mm67i7uyrrzg27t",
    },
    bluesky: "did:plc:ebk3b5xh4mm67i7uyrrzg27t",
    repositories: [{ id: "slopdotcash/charter", githubUrl: "https://github.com/slopdotcash/charter", integrationBranch: "main", githubId: String(repo.id), nodeId: repo.nodeId }],
    steward: {
      displayName: "Slop QA",
      github: { actorId: "7000", nodeId: "O_slopdotcash", login: "slopdotcash", type: "Organization", profileUrl: "https://github.com/slopdotcash" },
    },
    authority: { repositoryId: String(repo.id), repositoryNodeId: repo.nodeId },
    terms: {
      repositoryLicense: { state: "detected", spdx: "MIT", url: null, commitSha: null, fileSha256: null },
    },
    funding: { addresses: [], commitments: [] },
    reward: {
      kind: "monthly-pool",
      currency: "USDC",
      chain: "base",
      rewardStartAt: "2026-10-01T00:00:00.000Z",
      cycle: "calendar-month-utc",
      monthlyCapMinor: "10000000000",
      monthlyCapDisplay: "$10,000",
      committedMinor: "10000000000",
      paymentMode: "automatic",
      feeBasisPoints: 200,
      unusedFunds: "rollover-without-cap-increase",
      fundingState: "funded",
    },
    securityBounty: {
      rewardMode: "separate",
      status: "open",
      eligibility: "in-scope-security",
      amount: {
        network: "base-mainnet",
        currency: "USDC",
        decimals: 6,
        grossMinor: "5000000000",
        asset: { kind: "stablecoin", symbol: "USDC" },
      },
      capacity: { awards: null, closesAt: null },
      approvers: {
        technical: [{ githubId: String(defaultRoles.owner.id) }],
        financial: [{ githubId: String(defaultRoles.owner.id) }],
        dispute: [{ githubId: String(defaultRoles.admin.id) }],
      },
      intake: { repository: "slopdotcash/charter" },
      funding: { state: "pledged" },
      terms: {
        includedAssets: "Core smart contracts and API handlers",
        excludedDependencies: "Third-party dev dependencies",
        excludedFindings: "Social engineering and DoS",
        testingPermission: "Local forked testing only",
        severityRubric: "Critical/High fund loss or auth bypass",
        lossDefinition: "Direct user or treasury loss",
        exhaustionRule: "First valid report wins",
        dispute: "Slop admin review within 14 days",
        disclosure: "Coordinated disclosure after fix",
        safeHarbor: "Good-faith security research protected",
      },
    },
    slopbot: { automaticClosure: false, automaticClosureConsent: false, wantedIssues: true, submissionFee: true },
    updatedAt: now,
  };
}

function makeCommunityManifest(now: string, repo: { readonly id: number; readonly nodeId: string }) {
  return {
    schemaVersion: "1",
    id: "community-lib",
    slug: "community-lib",
    name: "Community Lib",
    description: "Community points-only library.",
    status: "active",
    listingTier: "community",
    headline: "Community points-only library.",
    goal: "Open-source utilities rewarded in Slop Points.",
    links: { repository: "https://github.com/slopdotcash/community-lib" },
    repositories: [{ id: "slopdotcash/community-lib", githubUrl: "https://github.com/slopdotcash/community-lib", integrationBranch: "main", githubId: String(repo.id), nodeId: repo.nodeId }],
    steward: {
      displayName: "Slop QA",
      github: { actorId: "7000", nodeId: "O_slopdotcash", login: "slopdotcash", type: "Organization", profileUrl: "https://github.com/slopdotcash" },
    },
    authority: { repositoryId: String(repo.id), repositoryNodeId: repo.nodeId },
    terms: {
      repositoryLicense: { state: "detected", spdx: "MIT", url: null, commitSha: null, fileSha256: null },
    },
    funding: { addresses: [], commitments: [] },
    reward: {
      kind: "monthly-pool",
      currency: "USDC",
      chain: "base",
      rewardStartAt: "2026-10-01T00:00:00.000Z",
      cycle: "calendar-month-utc",
      monthlyCapMinor: "0",
      monthlyCapDisplay: "$0",
      committedMinor: "0",
      paymentMode: "disabled",
      feeBasisPoints: 100,
      unusedFunds: "rollover-without-cap-increase",
      fundingState: "pledged",
    },
    updatedAt: now,
  };
}

function makePausedManifest(now: string, repo: { readonly id: number; readonly nodeId: string }) {
  return {
    schemaVersion: "1",
    id: "paused-kit",
    slug: "paused-kit",
    name: "Paused Kit",
    description: "Paused project fixture.",
    status: "paused",
    listingTier: "community",
    headline: "Paused project fixture.",
    goal: "Temporarily paused project.",
    links: { repository: "https://github.com/slopdotcash/paused-kit" },
    repositories: [{ id: "slopdotcash/paused-kit", githubUrl: "https://github.com/slopdotcash/paused-kit", integrationBranch: "main", githubId: String(repo.id), nodeId: repo.nodeId }],
    steward: {
      displayName: "Slop QA",
      github: { actorId: "7000", nodeId: "O_slopdotcash", login: "slopdotcash", type: "Organization", profileUrl: "https://github.com/slopdotcash" },
    },
    authority: { repositoryId: String(repo.id), repositoryNodeId: repo.nodeId },
    terms: {
      repositoryLicense: { state: "detected", spdx: "MIT", url: null, commitSha: null, fileSha256: null },
    },
    funding: { addresses: [], commitments: [] },
    reward: {
      kind: "monthly-pool",
      currency: "USDC",
      chain: "base",
      rewardStartAt: "2026-10-01T00:00:00.000Z",
      cycle: "calendar-month-utc",
      monthlyCapMinor: "0",
      monthlyCapDisplay: "$0",
      committedMinor: "0",
      paymentMode: "disabled",
      feeBasisPoints: 100,
      unusedFunds: "rollover-without-cap-increase",
      fundingState: "pledged",
    },
    updatedAt: now,
  };
}

async function seedCanonicalDatabase(
  box: EmulatedBox,
  execSql: (sql: string, params?: readonly (string | number | null)[]) => Promise<void>,
): Promise<void> {
  const now = "2026-12-01T12:00:00.000Z";
  const { world } = box.fakes.github;
  const manifests = [
    makeCharterManifest(now, world.repo("slopdotcash/charter")),
    makeCommunityManifest(now, world.repo("slopdotcash/community-lib")),
    makePausedManifest(now, world.repo("slopdotcash/paused-kit")),
  ];
  for (const manifest of manifests) {
    const text = JSON.stringify(manifest);
    const digest = sha256Hex(text);
    await execSql(
      "INSERT INTO project_revisions(project_id,revision,manifest,manifest_sha256,reason,actor_github_id,actor_github_login,created_at) VALUES(?,?,?,?,?,?,?,?)",
      [manifest.id, 1, text, digest, "Canonical QA seed revision.", String(defaultRoles.owner.id), defaultRoles.owner.login, now],
    );
    await execSql(
      "INSERT INTO projects(id,status,revision,manifest,manifest_sha256,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
      [manifest.id, manifest.status, 1, text, digest, now, now],
    );
    for (const repo of manifest.repositories) {
      await execSql(
        "INSERT INTO project_repositories(repository_key,project_id) VALUES(?,?)",
        [repo.id.toLowerCase(), manifest.id],
      );
    }
  }
  await execSql(
    "INSERT OR IGNORE INTO points_members(actor_id,github_id,login,joined_at,public,welcome) VALUES(?,?,?,?,1,5)",
    [defaultRoles.contributor.nodeId, String(defaultRoles.contributor.id), defaultRoles.contributor.login, now],
  );
}

async function readIncomingBody(req: IncomingMessage): Promise<Uint8Array | undefined> {
  const method = (req.method ?? "GET").toUpperCase();
  if (method === "GET" || method === "HEAD") return undefined;
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk as Uint8Array));
  return chunks.length > 0 ? new Uint8Array(Buffer.concat(chunks)) : undefined;
}

async function startLoopbackBridge(
  dispatchSite: (request: WorkerRequest) => Promise<WorkerResponse>,
): Promise<{ readonly server: Server; readonly origin: string }> {
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    void (async () => {
      const body = await readIncomingBody(req);
      const headers: Record<string, string> = {};
      for (const [key, value] of Object.entries(req.headers)) {
        if (value === undefined || key.toLowerCase() === "host") continue;
        headers[key] = Array.isArray(value) ? value.join(", ") : value;
      }
      const targetUrl = new URL(req.url ?? "/", SITE_ORIGIN).toString();
      const workerReq = new WorkerRequest(targetUrl, {
        method: req.method ?? "GET",
        headers,
        redirect: "manual",
        ...(body ? { body } : {}),
      });
      const workerRes = await dispatchSite(workerReq);
      const bytes = workerRes.status === 204 || workerRes.status === 304 ? Buffer.alloc(0) : Buffer.from(await workerRes.arrayBuffer());
      const outHeaders: Record<string, string | string[]> = {};
      workerRes.headers.forEach((value, key) => {
        if (key.toLowerCase() === "set-cookie") return;
        outHeaders[key] = value;
      });
      const cookies = workerRes.headers.getSetCookie();
      if (cookies.length > 0) outHeaders["set-cookie"] = cookies;
      res.writeHead(workerRes.status, outHeaders);
      res.end(bytes);
    })().catch((error: unknown) => {
      res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      res.end(error instanceof Error ? error.message : String(error));
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("QA loopback bridge failed to bind an ephemeral port");
  }
  return { server, origin: `http://127.0.0.1:${address.port}` };
}

function redirectHtml(location: string, cookies: readonly string[]): {
  readonly status: number;
  readonly headers: Record<string, string>;
  readonly body: string;
} {
  const headers: Record<string, string> = { "content-type": "text/html; charset=utf-8" };
  if (cookies.length > 0) headers["set-cookie"] = cookies.join("\n");
  return {
    status: 200,
    headers,
    body: `<!doctype html><script>location.replace(${JSON.stringify(location)})</script>`,
  };
}

async function fulfillWorkerRoute(
  route: QaRouteLike,
  dispatch: (request: WorkerRequest) => Promise<WorkerResponse> | WorkerResponse,
  targetUrl: string,
): Promise<void> {
  const req = route.request();
  const rawHeaders = await req.allHeaders().catch(() => undefined);
  if (rawHeaders === undefined) {
    await route.abort("aborted").catch(() => undefined);
    return;
  }
  const headers = Object.fromEntries(Object.entries(rawHeaders).filter(([name]) => !name.startsWith(":")));
  const body = req.postDataBuffer();
  const workerReq = new WorkerRequest(targetUrl, {
    method: req.method(),
    headers,
    redirect: "manual",
    ...(body === null ? {} : { body: new Uint8Array(body) }),
  });
  const response = await Promise.resolve(dispatch(workerReq)).catch(() => undefined);
  if (response === undefined) {
    await route.abort("failed").catch(() => undefined);
    return;
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  const outHeaders: Record<string, string> = {};
  response.headers.forEach((value, name) => {
    if (name !== "set-cookie") outHeaders[name] = value;
  });
  const cookies = response.headers.getSetCookie();
  if (cookies.length > 0) outHeaders["set-cookie"] = cookies.join("\n");
  const location = response.headers.get("location");
  if (req.isNavigationRequest() && location !== null && response.status >= 300 && response.status < 400) {
    const resolved = new URL(location, targetUrl).href;
    await route.fulfill(redirectHtml(resolved, cookies)).catch(() => undefined);
    return;
  }
  await route.fulfill({ status: response.status, headers: outHeaders, body: bytes }).catch(() => undefined);
}

function findLatestParRedirect(box: EmulatedBox): { readonly redirectUri: string; readonly state: string } | undefined {
  const recorded = box.servers.atproto.requests.list();
  for (let i = recorded.length - 1; i >= 0; i -= 1) {
    const entry = recorded[i];
    if (entry?.path !== "/oauth/par" || entry.method !== "POST") continue;
    if (typeof entry.body === "string") {
      const params = new URLSearchParams(entry.body);
      const redirectUri = params.get("redirect_uri");
      const state = params.get("state");
      if (redirectUri && state) return { redirectUri, state };
    } else if (entry.body !== null && typeof entry.body === "object") {
      const record = entry.body as Readonly<Record<string, unknown>>;
      const redirectUri = typeof record.redirect_uri === "string" ? record.redirect_uri : undefined;
      const state = typeof record.state === "string" ? record.state : undefined;
      if (redirectUri && state) return { redirectUri, state };
    }
  }
  return undefined;
}

function buildQaWorkerConfig(params: {
  readonly artifacts: BuiltArtifacts;
  readonly box: EmulatedBox;
  readonly mail: MailCapture;
  readonly mergeVerifier: LocalMergeVerifier;
  readonly readToken: string;
  readonly scannerConfigured: string;
  readonly blueskyClientKey: string;
  readonly extraVars?: Readonly<Record<string, string>>;
}): WorkerOptions {
  const { artifacts, box, mail, mergeVerifier, readToken, scannerConfigured, blueskyClientKey, extraVars } = params;
  return {
    script: artifacts.siteScript,
    assets: artifacts.assets,
    d1: { SLOP_DB: "slop-private" },
    r2: ["PRIVATE_TRACES", "SECURITY_REPORTS", "VETTING_EVIDENCE", "PUBLIC_DATA", "BLOG_MEDIA"],
    services: {
      SLOPBOT_VALUE_IMPORT: { worker: "slopbot", entrypoint: "HistoricalValuePublisher" },
    },
    vars: {
      ADMIN_GITHUB_IDS: String(defaultRoles.admin.id),
      PROJECT_MODERATOR_GITHUB_IDS: String(defaultRoles.admin.id),
      OPERATOR_GITHUB_IDS: String(defaultRoles.admin.id),
      SLOP_ENVIRONMENT: "production",
      PUBLIC_SITE_URL: SITE_ORIGIN,
      PAYMENTS_ALLOWED_ORIGIN: SITE_ORIGIN,
      PAYMENT_NETWORKS: JSON.stringify(["base-mainnet"]),
      PAYMENT_RPC_URLS: JSON.stringify({ "base-mainnet": "https://mainnet.base.org/" }),
      MONTHLY_PAYMENT_SCHEDULE: '{"firstPeriod":"2026-11","cutoffSecondsAfterPeriodEnd":259200}',
      SLOP_PRIVATE_INTAKE_MODE: "on",
      SECURITY_REPORT_DEPOSIT: "live",
      TRACE_AUTH_SECRET,
      SLOP_GITHUB_READ_TOKEN: readToken,
      VETTING_RESULT_PUBLIC_KEYS: scannerConfigured,
      BLUESKY_REPLY: "on",
      TANGLED_LINK: "on",
      BLUESKY_CLIENT_KEY: blueskyClientKey,
      BLUESKY_STORE_KEY,
      X_CLIENT_ID,
      X_CLIENT_SECRET,
      PUBLIC_DATA_TOKEN,
      ...(extraVars ?? {}),
    },
    outbound: box.outboundHandler,
    workers: {
      SLOPBOT: {
        name: "slopbot",
        script: artifacts.slopbotScript,
        routes: [`${new URL(SLOPBOT_ORIGIN).host}/*`],
        d1: { SLOPBOT_DB: "slop-private" },
        queues: {
          producers: { SLOPBOT_QUEUE: "slopbot-jobs" },
          consumers: {
            "slopbot-jobs": { maxRetries: 5, deadLetterQueue: "slopbot-jobs-dlq" },
            "slopbot-jobs-dlq": { maxRetries: 0 },
          },
        },
        services: {
          SLOP_NOTIFY: { worker: "notify" },
          VALUE_MERGE_VERIFIER: mergeVerifier.serviceBinding,
        },
        vars: {
          SLOPBOT_APP_ID: box.fakes.github.app.id,
          SLOPBOT_APP_PRIVATE_KEY: box.fakes.github.app.privateKeyPem,
          SLOPBOT_APP_USER_ID: String(box.fakes.github.app.bot.id),
          SLOPBOT_WEBHOOK_SECRET: box.fakes.github.app.webhookSecret,
          SLOPBOT_CLOSURE_ENABLED: "false",
          SLOPBOT_EVIDENCE_CLOSURE_ENABLED: "true",
          SUBMISSION_FEE_MODE: "live",
          SLOPBOT_ORBIO_FALLBACK: "on",
          SURPLUS_API_KEY: QA_SURPLUS_API_KEY,
          ORBIO_API_KEY: QA_ORBIO_API_KEY,
          ADMIN_GITHUB_IDS: String(defaultRoles.admin.id),
          PROJECT_MODERATOR_GITHUB_IDS: String(defaultRoles.admin.id),
          GITHUB_API_BASE_URL: box.origins.github,
          SURPLUS_BASE_URL: box.origins.providers,
          ORBIO_BASE_URL: box.origins.providers,
        },
      },
      SLOP_IDENTITY: {
        name: "identity",
        script: artifacts.identityScript,
        routes: [`${new URL(IDENTITY_ORIGIN).host}/*`],
        d1: { IDENTITY_DB: "slop-private" },
        ratelimits: {
          IDENTITY_START_LIMITER: { limit: 600, period: 60 },
          IDENTITY_POLL_LIMITER: { limit: 6000, period: 60 },
        },
        services: {
          REPORTING_READINESS: { worker: "slopbot", entrypoint: "ReportingReadinessRefresher" },
          SLOP_NOTIFY: { worker: "notify" },
        },
        vars: {
          SLOP_ENVIRONMENT: "production",
          GITHUB_APP_CLIENT_ID: box.fakes.github.app.clientId,
          GITHUB_APP_CLIENT_SECRET: box.fakes.github.app.clientSecret,
          IDENTITY_STATE_KEY,
          IDENTITY_ASSERTION_KEY,
        },
      },
      SLOP_NOTIFY: {
        name: "notify",
        script: artifacts.notifyScript,
        d1: { SLOP_DB: "slop-private" },
        email: { ADMIN_EMAIL: mail.binding },
        vars: {
          SLOP_ENVIRONMENT: "production",
          NOTIFY_FROM_ADDRESS: "notifications@slop.cash",
          NOTIFY_INBOX_URL: `${SITE_ORIGIN}/inbox`,
          NOTIFY_GENERAL_EMAIL_ENABLED: "true",
          ADMIN_GITHUB_IDS: String(defaultRoles.admin.id),
          PROJECT_MODERATOR_GITHUB_IDS: String(defaultRoles.admin.id),
          ADMIN_EMAILS: "admin@slop.test",
          NOTIFY_UNSUBSCRIBE_KEY,
        },
      },
      MERGE_VERIFIER_SERVICE: mergeVerifier.worker,
    },
  };
}

export async function bootEmulatedApp(options: BootEmulatedAppOptions = {}): Promise<EmulatedApp> {
  const box = await startEmulatedBox(options.box);
  const mail = mailCapture();
  const mergeVerifier = createLocalMergeVerifier(() => box.fakes.github.world);
  const scanner = makeScannerKey();
  const blueskyClientKey = await makeBlueskyClientKey();
  seedEmulators(box);

  const readToken = box.fakes.github.tokens.user(defaultRoles.reader.login);
  const artifacts = await getArtifacts();
  const workerConfig = buildQaWorkerConfig({
    artifacts,
    box,
    mail,
    mergeVerifier,
    readToken,
    scannerConfigured: scanner.configured,
    blueskyClientKey,
    extraVars: options.extraVars,
  });

  const mf = startWorker(workerConfig);
  let bridgeServer: Server | undefined;
  try {
    await mf.ready;
    const failed = (await migrate(mf, "SLOP_DB", migrationsDir)).find((file) => file.error !== undefined);
    if (failed !== undefined) throw new Error(`QA D1 migration ${failed.file} failed: ${failed.error}`);

    const querySql = async <T = Readonly<Record<string, unknown>>>(
      sqlText: string,
      params: readonly (string | number | null)[] = [],
    ): Promise<readonly T[]> => {
      const db = (await mf.getD1Database("SLOP_DB", "worker")) as unknown as D1Handle;
      return (await db.prepare(sqlText).bind(...params).all<T>()).results;
    };

    const execSql = async (sqlText: string, params: readonly (string | number | null)[] = []): Promise<void> => {
      const db = (await mf.getD1Database("SLOP_DB", "worker")) as unknown as D1Handle;
      await db.prepare(sqlText).bind(...params).run();
    };

    if (options.seedCanonical !== false) {
      await seedCanonicalDatabase(box, execSql);
    }

    const dispatchSite = (request: WorkerRequest): Promise<WorkerResponse> => mf.dispatchFetch(request);
    const dispatchIdentity = (request: WorkerRequest): Promise<WorkerResponse> => mf.dispatchFetch(request);
    const dispatchSlopbot = (request: WorkerRequest): Promise<WorkerResponse> => mf.dispatchFetch(request);

    const bridge = await startLoopbackBridge(dispatchSite);
    bridgeServer = bridge.server;

    let githubConsentUser: string = defaultRoles.contributor.login;
    let atprotoConsentCode = "code-tangled-alice";
    const browserUnexpectedRequests: string[] = [];

    const githubLoopbackHost = new URL(box.origins.github).host;
    const providersLoopbackHost = new URL(box.origins.providers).host;
    const credentials: readonly CredentialBoundaryRule[] = [
      { name: "GITHUB_APP_CLIENT_SECRET", secret: box.fakes.github.app.clientSecret, allowedHosts: ["github.com", "api.github.com", githubLoopbackHost], allowedServices: ["github"] },
      { name: "SLOP_GITHUB_READ_TOKEN", secret: readToken, allowedHosts: ["api.github.com", "github.com", githubLoopbackHost], allowedServices: ["github"] },
      { name: "QA_SURPLUS_API_KEY", secret: QA_SURPLUS_API_KEY, allowedHosts: ["api.surplusintelligence.ai", providersLoopbackHost], allowedServices: ["providers"] },
      { name: "QA_ORBIO_API_KEY", secret: QA_ORBIO_API_KEY, allowedHosts: ["api.orbio.so", providersLoopbackHost], allowedServices: ["providers"] },
      { name: "X_CLIENT_SECRET", secret: X_CLIENT_SECRET, allowedHosts: ["api.x.com"], allowedServices: ["xOAuth"] },
      { name: "TRACE_AUTH_SECRET", secret: TRACE_AUTH_SECRET, allowedHosts: [], allowedServices: [] },
    ];

    const publishDataFiles = async (
      files: readonly QaSeededFile[],
      timestamps?: { readonly leaderboardGeneratedAt?: string; readonly profilesGeneratedAt?: string },
    ): Promise<void> => {
      const manifestFiles: Array<{ readonly path: string; readonly size: number; readonly sha256: string }> = [];
      for (const file of files) {
        const digest = sha256Hex(file.bytes);
        const putRes = await dispatchSite(
          new WorkerRequest(`${SITE_ORIGIN}/api/v1/operator/data-files/${digest}`, {
            method: "PUT",
            headers: { authorization: `Bearer ${PUBLIC_DATA_TOKEN}`, "content-type": "application/octet-stream" },
            body: new Uint8Array(file.bytes),
          }),
        );
        if (putRes.status !== 200 && putRes.status !== 201) {
          throw new Error(`publishDataFiles(${file.path}) failed: HTTP ${putRes.status} ${await putRes.text()}`);
        }
        manifestFiles.push({ path: file.path, size: file.bytes.byteLength, sha256: digest });
      }
      const generation = {
        format: "slop-data-generation-v1",
        leaderboardGeneratedAt: timestamps?.leaderboardGeneratedAt ?? "2026-12-01T12:00:00.000Z",
        profilesGeneratedAt: timestamps?.profilesGeneratedAt ?? "2026-12-01T12:00:00.000Z",
        files: manifestFiles,
      };
      const postRes = await dispatchSite(
        new WorkerRequest(`${SITE_ORIGIN}/api/v1/operator/data-generations`, {
          method: "POST",
          headers: { authorization: `Bearer ${PUBLIC_DATA_TOKEN}`, "content-type": "application/json" },
          body: JSON.stringify(generation),
        }),
      );
      if (postRes.status !== 200) {
        throw new Error(`publishDataFiles manifest activation failed: HTTP ${postRes.status} ${await postRes.text()}`);
      }
    };

    const scannerRequest = async (method: "GET" | "POST" | "PUT", path: string, body: string) => {
      const bytes = new TextEncoder().encode(body);
      const timestamp = new Date().toISOString();
      const signature = sign(
        null,
        Buffer.from(["slop-vetting:v1", method, path, timestamp, sha256Hex(bytes)].join("\n")),
        scanner.privateKey,
      ).toString("base64");
      const headers = {
        "x-slop-vetting-key": scanner.id,
        "x-slop-vetting-timestamp": timestamp,
        "x-slop-vetting-signature": signature,
        "content-type": method === "PUT" ? "application/octet-stream" : "application/json",
      };
      const response = await dispatchSite(
        new WorkerRequest(`${SITE_ORIGIN}${path}`, {
          method,
          headers,
          redirect: "manual",
          ...(method === "GET" ? {} : { body: bytes }),
        }),
      );
      const text = await response.text();
      const parsed: unknown =
        text === ""
          ? null
          : (response.headers.get("content-type") ?? "").startsWith("application/json")
            ? JSON.parse(text)
            : text;
      return { status: response.status, body: parsed };
    };

    const attachBrowserRouting = async (context: QaBrowserContextLike): Promise<void> => {
      await context.route("**/*", async (route) => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.origin === SITE_ORIGIN || url.origin === TECH_ORIGIN || url.origin === bridge.origin) {
          await fulfillWorkerRoute(route, dispatchSite, url.origin === bridge.origin ? `${SITE_ORIGIN}${url.pathname}${url.search}` : url.href);
          return;
        }
        if (url.origin === IDENTITY_ORIGIN) {
          await fulfillWorkerRoute(route, dispatchIdentity, url.href);
          return;
        }
        if (url.origin === "https://api.github.com" && req.method() === "GET" && /^\/repos\/[^/]+\/[^/]+$/u.test(url.pathname)) {
          const anyOrigin = async (request: WorkerRequest): Promise<WorkerResponse> => {
            const answer = await box.outboundHandler(request);
            const headers = new Headers([...answer.headers]);
            headers.set("access-control-allow-origin", "*");
            return new WorkerResponse(await answer.text(), { status: answer.status, headers: [...headers] });
          };
          await fulfillWorkerRoute(route, anyOrigin, url.href);
          return;
        }
        if (url.origin === "https://github.com" && url.pathname === "/login/oauth/authorize") {
          const next = new URL(url.href);
          next.searchParams.set("login", githubConsentUser);
          await fulfillWorkerRoute(route, box.outboundHandler, next.href);
          return;
        }
        if (url.origin === "https://x.com" && url.pathname === "/i/oauth2/authorize") {
          await fulfillWorkerRoute(route, box.outboundHandler, url.href);
          return;
        }
        if ((url.origin === "https://bsky.social" || url.origin === "https://tngl.sh") && url.pathname === "/oauth/authorize") {
          const par = findLatestParRedirect(box);
          if (par) {
            const callback = new URL(par.redirectUri);
            callback.searchParams.set("state", par.state);
            callback.searchParams.set("iss", url.origin);
            callback.searchParams.set("code", atprotoConsentCode);
            await route.fulfill(redirectHtml(callback.toString(), [])).catch(() => undefined);
            return;
          }
        }
        if (url.hostname === "avatars.githubusercontent.com") {
          await route.fulfill({ status: 200, contentType: "image/svg+xml", body: PLACEHOLDER_AVATAR }).catch(() => undefined);
          return;
        }
        if (url.hostname === "static.cloudflareinsights.com") {
          await route.fulfill({ status: 200, contentType: "text/javascript", body: "" }).catch(() => undefined);
          return;
        }
        browserUnexpectedRequests.push(`${req.method()} ${url.origin}${url.pathname}`);
        await route.abort("blockedbyclient").catch(() => undefined);
      });
    };

    const runNotifyCron = async (): Promise<{ readonly outcome: string }> => {
      const notify = (await mf.getWorker("notify")) as unknown as ScheduledWorkerHandle;
      return notify.scheduled({ cron: "*/5 * * * *" });
    };

    const runSlopbotCron = async (): Promise<{ readonly outcome: string }> => {
      const slopbot = (await mf.getWorker("slopbot")) as unknown as ScheduledWorkerHandle;
      return slopbot.scheduled({ cron: "*/5 * * * *" });
    };

    const close = async (): Promise<void> => {
      await Promise.allSettled([
        bridgeServer
          ? new Promise<void>((resolve) => {
              bridgeServer?.closeAllConnections();
              bridgeServer?.close(() => resolve());
            })
          : Promise.resolve(),
        mf.dispose(),
        box.stopAll(),
      ]);
    };

    return {
      origin: bridge.origin,
      siteOrigin: SITE_ORIGIN,
      techOrigin: TECH_ORIGIN,
      identityOrigin: IDENTITY_ORIGIN,
      slopbotOrigin: SLOPBOT_ORIGIN,
      box,
      mail,
      mergeVerifier,
      roles: defaultRoles,
      credentials,
      browserUnexpectedRequests,
      dispatchSite,
      dispatchIdentity,
      dispatchSlopbot,
      querySql,
      execSql,
      publishDataFiles,
      scannerRequest,
      setGitHubConsentUser: (login) => {
        githubConsentUser = login;
      },
      setAtprotoConsentCode: (code) => {
        atprotoConsentCode = code;
      },
      attachBrowserRouting,
      runNotifyCron,
      runSlopbotCron,
      assertNoBrowserUnexpectedRequests: () => {
        if (browserUnexpectedRequests.length === 0) return;
        throw new Error(`Browser attempted unexpected external requests (${browserUnexpectedRequests.length}): ${browserUnexpectedRequests.join(", ")}`);
      },
      close,
      [Symbol.asyncDispose]: close,
    };
  } catch (error) {
    if (bridgeServer) {
      await new Promise<void>((resolve) => {
        bridgeServer?.closeAllConnections();
        bridgeServer?.close(() => resolve());
      });
    }
    await mf.dispose().catch(() => undefined);
    await box.stopAll().catch(() => undefined);
    throw error;
  }
}
