import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Test from "@alchemy.run/test/Vitest";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import { describe, expect, it } from "vitest";
import {
  hashAssetDirectory,
  resolveStage,
  StageGuardError,
  verifyDeploymentEndpoints,
} from "vibestack/alchemy";
import { statements as splitSqlStatements } from "../packages/platform/src/testing.ts";
import {
  assertSlopStageIsolation,
  attesterLogicalId,
  findConfigIsolationIssue,
  findReviewedConfig,
  findServiceBinding,
  isServiceReleaseEnabled,
  loadPagesRoutes,
  loadReviewedConfigs,
  PINNED_MIGRATION_COUNT,
  PINNED_MIGRATION_LEDGER_SHA256,
  PUBLICATION_ORDER,
  resolveSlopStatePrefix,
  selectAttesterConfigs,
  verifyPinnedMigrationLedger,
  verifyReleaseManifest,
} from "./catalog.ts";
import { describeSlopStateBackend, resolveSlopStateLayer } from "./state.ts";

const rootDir = path.resolve(import.meta.dirname, "..");
const appDistDir = path.join(rootDir, "apps/app/dist");
const bucketProbeScript = path.join(import.meta.dirname, "bucket-probe.mjs");
const testStage = resolveStage({ mode: "test", cwd: rootDir, env: {} }).stage;

describe("slopdotcash Alchemy catalog and stage invariants", () => {
  it("loads reviewed configs, enforces stage isolation, and blocks production leakage into staging/dev", () => {
    const reviewed = loadReviewedConfigs(rootDir);
    expect(reviewed.length).toBeGreaterThanOrEqual(20);
    expect(PUBLICATION_ORDER).toContain("IdentityWorker");
    expect(PUBLICATION_ORDER.indexOf("Notify")).toBeLessThan(
      PUBLICATION_ORDER.indexOf("IdentityWorker"),
    );

    const prodTarget = resolveStage({ stage: "production", cwd: rootDir, env: {} });
    const stagingTarget = resolveStage({ stage: "staging", cwd: rootDir, env: {} });
    const devTarget = resolveStage({ mode: "dev", cwd: rootDir, env: {} });

    expect(() => assertSlopStageIsolation(prodTarget, reviewed)).not.toThrow();
    expect(() => assertSlopStageIsolation(stagingTarget, reviewed)).not.toThrow();
    expect(() => assertSlopStageIsolation(devTarget, reviewed)).not.toThrow();

    expect(() =>
      assertSlopStageIsolation(stagingTarget, reviewed, {
        resourceIds: { SLOP_DB: "1b453124-2709-45af-8389-151a8105c461" },
      }),
    ).toThrow(StageGuardError);

    expect(() =>
      assertSlopStageIsolation(devTarget, reviewed, {
        domains: ["slop.cash"],
      }),
    ).toThrow(StageGuardError);

    for (const tier of ["Production", "Staging"] as const) {
      const pages = findReviewedConfig(reviewed, "app", "pages", tier);
      const tracesBucket = pages.file.r2_buckets?.find((b) => b.binding === "PRIVATE_TRACES")?.bucket_name;
      const reportsBucket = pages.file.r2_buckets?.find((b) => b.binding === "SECURITY_REPORTS")?.bucket_name;
      expect(tracesBucket).toBeDefined();
      expect(reportsBucket).toBeDefined();
      expect(tracesBucket).not.toBe(reportsBucket);
    }

    const sharedBucketConfigs = reviewed.map((entry) =>
      entry.app === "app" && entry.worker === "pages" && entry.environment === "Staging"
        ? {
            ...entry,
            file: {
              ...entry.file,
              r2_buckets: (entry.file.r2_buckets ?? []).map((bucket) =>
                bucket.binding === "SECURITY_REPORTS"
                  ? { ...bucket, bucket_name: "slop-staging-traces" }
                  : bucket,
              ),
            },
          }
        : entry,
    );
    expect(findConfigIsolationIssue(sharedBucketConfigs)).toContain(
      "binds PRIVATE_TRACES and SECURITY_REPORTS to the same bucket",
    );

    const missingReportsBucketConfigs = reviewed.map((entry) =>
      entry.app === "app" && entry.worker === "pages" && entry.environment === "Staging"
        ? {
            ...entry,
            file: {
              ...entry.file,
              r2_buckets: (entry.file.r2_buckets ?? []).filter(
                (bucket) => bucket.binding !== "SECURITY_REPORTS",
              ),
            },
          }
        : entry,
    );
    expect(findConfigIsolationIssue(missingReportsBucketConfigs)).toContain(
      "must bind PRIVATE_TRACES and SECURITY_REPORTS to separate R2 buckets",
    );

    expect(() =>
      assertSlopStageIsolation(stagingTarget, reviewed, {
        resourceIds: { WORKER: "slop-slopbot" },
      }),
    ).toThrow(StageGuardError);

    expect(() =>
      assertSlopStageIsolation(stagingTarget, reviewed, {
        resourceIds: { QUEUE: "slopbot-jobs" },
      }),
    ).toThrow(StageGuardError);

    const previewTarget = resolveStage({ stage: "pr-42", cwd: rootDir, env: {} });
    expect(previewTarget.kind).toBe("preview");
    expect(() => assertSlopStageIsolation(previewTarget, reviewed)).toThrow(/Unsupported preview stage/u);
  });

  it("verifies release manifest SHA-256 and environment parity", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-manifest-test-"));
    try {
      const payload = JSON.stringify({ environment: "staging", sourceSha: "a".repeat(40) });
      fs.writeFileSync(path.join(tmpDir, "release-manifest.json"), payload, "utf8");
      const ok = verifyReleaseManifest(tmpDir, undefined, "staging");
      expect(ok.environment).toBe("staging");
      expect(verifyReleaseManifest(tmpDir, ok.sha256, "staging").sha256).toBe(ok.sha256);
      expect(() => verifyReleaseManifest(tmpDir, ok.sha256, "production")).toThrow(
        /Release manifest environment mismatch/u,
      );
      expect(() => verifyReleaseManifest(tmpDir, "0".repeat(64), "staging")).toThrow(
        /Release manifest SHA-256 mismatch/u,
      );
      fs.writeFileSync(
        path.join(tmpDir, "release-manifest.json"),
        JSON.stringify({ sourceSha: "a".repeat(40) }),
        "utf8",
      );
      expect(() => verifyReleaseManifest(tmpDir, undefined, "staging")).toThrow(
        /Release manifest environment mismatch/u,
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("verifies the 164 pinned SQL migrations and Pages routes", () => {
    const ledger = verifyPinnedMigrationLedger(rootDir);
    expect(ledger.pinnedCount).toBe(PINNED_MIGRATION_COUNT);
    expect(ledger.pinnedSha256).toBe(PINNED_MIGRATION_LEDGER_SHA256);
    expect(ledger.count).toBeGreaterThanOrEqual(PINNED_MIGRATION_COUNT);

    const routes = loadPagesRoutes(rootDir);
    expect(routes).toContain("/api/v1/*");
    expect(routes).toContain("/");
    expect(routes).toContain("/secure-your-repo/");
    expect(routes).not.toContain("/sloperator");
    expect(routes).not.toContain("/sloperator/");
    expect(routes).toContain("/how-it-works/");
    expect(routes).toContain("/security/");
    expect(routes).toContain("/requested/");
    expect(routes).toContain("/points/");
    expect(routes).toContain("/record/");
    expect(routes).toContain("/receipts/");
    expect(routes).toContain("/deposit/");
    expect(routes).toContain("/referrals/");
    expect(routes).toContain("/buyback/");
    expect(routes).toContain("/october-allocation/");
    expect(routes).toContain("/sponsored-pools/");
    expect(routes).toContain("/privacy/");
    expect(routes).toContain("/login/");
    expect(routes).toContain("/account/");
    expect(routes).toContain("/inbox/");
    expect(routes).toContain("/earnings/");
  });

  it("isolates remote state prefixes by GitHub environment and stage", () => {
    const prodTarget = resolveStage({ stage: "production", cwd: rootDir, env: {} });
    const stagingTarget = resolveStage({ stage: "staging", cwd: rootDir, env: {} });
    const devTarget = resolveStage({ mode: "dev", cwd: rootDir, env: {} });
    expect(resolveSlopStatePrefix(stagingTarget, {})).toBe("alchemy/slop-staging/");
    expect(resolveSlopStatePrefix(prodTarget, {})).toBe("alchemy/slop-production/");
    expect(
      resolveSlopStatePrefix(prodTarget, { SLOP_GITHUB_ENVIRONMENT: "eliza-army-production" }),
    ).toBe("alchemy/eliza-army-production/");

    const r2Env = {
      CLOUDFLARE_ACCOUNT_ID: "acct-test",
      R2_STATE_BUCKET: "slop-state",
      R2_STATE_ACCESS_KEY_ID: "key-id",
      R2_STATE_SECRET_ACCESS_KEY: "secret-key",
    };
    expect(describeSlopStateBackend(devTarget, r2Env)).toEqual({ kind: "local" });
    expect(describeSlopStateBackend(stagingTarget, r2Env)).toEqual({
      kind: "r2",
      prefix: "alchemy/slop-staging/",
      config: {
        kind: "s3",
        accountId: "acct-test",
        bucket: "slop-state",
        accessKeyId: "key-id",
        secretAccessKey: "secret-key",
      },
    });
    expect(
      describeSlopStateBackend(prodTarget, {
        CLOUDFLARE_ACCOUNT_ID: "acct-test",
        ALCHEMY_STATE_STORE: "cloudflare",
      }),
    ).toEqual({ kind: "cloudflare", accountId: "acct-test" });
    expect(describeSlopStateBackend(stagingTarget, {})).toEqual({ kind: "local" });
    expect(
      describeSlopStateBackend(prodTarget, {
        CLOUDFLARE_ACCOUNT_ID: "acct-test",
        ALCHEMY_STATE_STORE: " Cloudflare ",
      }),
    ).toEqual({ kind: "cloudflare", accountId: "acct-test" });
    expect(() =>
      describeSlopStateBackend(stagingTarget, { ...r2Env, R2_STATE_SECRET_ACCESS_KEY: " " }),
    ).toThrow(/R2_STATE_SECRET_ACCESS_KEY/);
    expect(() =>
      describeSlopStateBackend(prodTarget, { R2_STATE_BUCKET: "slop-state" }),
    ).toThrow(/CLOUDFLARE_ACCOUNT_ID/);
    expect(() =>
      describeSlopStateBackend(prodTarget, { ALCHEMY_STATE_STORE: "r2" }),
    ).toThrow(/ALCHEMY_STATE_STORE/);
    expect(resolveSlopStateLayer(rootDir, {})).toBeDefined();
  });

  it("wires sandbox, all 8 payment attesters, PUBLIC_DATA R2, queue consumers, and all service bindings across tiers", () => {
    const reviewed = loadReviewedConfigs(rootDir);

    for (const tier of ["Production", "Staging"] as const) {
      expect(isServiceReleaseEnabled("PaymentAttesters", tier)).toBe(true);
      const attesters = selectAttesterConfigs(reviewed, tier);
      expect(attesters).toHaveLength(4);
      const attesterNames = new Set(attesters.map((entry) => entry.file.name));
      const logicalIds = new Set(attesters.map((entry) => attesterLogicalId(entry)));
      expect(logicalIds.size).toBe(4);
      for (const attester of attesters) {
        expect(attester.file.durable_objects?.bindings).toEqual([
          { name: "JOURNAL", class_name: "PaymentSignerJournal" },
        ]);
      }

      const sandbox = findReviewedConfig(reviewed, "security", "sandbox", tier);
      expect(sandbox.file.containers?.[0]?.class_name).toBe("OfflineSandbox");
      expect(sandbox.file.durable_objects?.bindings?.[0]).toEqual({
        name: "RUNNER",
        class_name: "OfflineSandbox",
      });

      const pages = findReviewedConfig(reviewed, "app", "pages", tier);
      expect(pages.file.r2_buckets?.some((b) => b.binding === "PUBLIC_DATA")).toBe(true);
      expect(findServiceBinding(pages, "SLOPBOT_VALUE_IMPORT")?.entrypoint).toBe(
        "HistoricalValuePublisher",
      );
      expect(findServiceBinding(pages, "VETTING_SANDBOX")?.service).toBe(sandbox.file.name);

      const identity = findReviewedConfig(reviewed, "backend", "identity", tier);
      expect(findServiceBinding(identity, "REPORTING_READINESS")?.entrypoint).toBe(
        "ReportingReadinessRefresher",
      );

      const slopbot = findReviewedConfig(reviewed, "slopbot", "slopbot", tier);
      expect(findServiceBinding(slopbot, "VALUE_MERGE_VERIFIER")).toEqual({
        binding: "VALUE_MERGE_VERIFIER",
        service: sandbox.file.name,
        entrypoint: "MergeVerifier",
      });
      if (tier === "Production") {
        expect(findServiceBinding(slopbot, "SLOP_NOTIFY")?.service).toBe("slop-notify");
        expect(slopbot.file.queues?.consumers?.[0]?.queue).toBe("slopbot-jobs");
        expect(slopbot.file.queues?.consumers?.[0]?.dead_letter_queue).toBe("slopbot-jobs-dlq");
      }

      const backup = findReviewedConfig(reviewed, "operations", "backup", tier);
      expect(backup.file.queues?.consumers?.[0]?.queue).toBe(
        backup.file.queues?.producers?.[0]?.queue,
      );
      expect(backup.file.queues?.consumers?.[0]?.dead_letter_queue).toBeTruthy();

      const payments = findReviewedConfig(reviewed, "settlement", "payments", tier);
      const evmExecutor = findServiceBinding(payments, "EVM_PAYMENT_EXECUTOR");
      const solanaExecutor = findServiceBinding(payments, "SOLANA_PAYMENT_EXECUTOR");
      expect(evmExecutor && attesterNames.has(evmExecutor.service)).toBe(true);
      expect(solanaExecutor && attesterNames.has(solanaExecutor.service)).toBe(true);
    }
  });
});

describe("staging route isolation", () => {
  it("refuses a staging route that shares a production route under another spelling", () => {
    const reviewed = loadReviewedConfigs(rootDir);
    const productionRoute = reviewed
      .filter((entry) => entry.environment === "Production" && !entry.template)
      .flatMap((entry) => entry.file.routes ?? [])
      .map((route) => route.pattern)
      .find((pattern) => /^[a-z0-9.-]+$/u.test(pattern));
    expect(productionRoute).toBeDefined();
    for (const spelling of [productionRoute!.toUpperCase(), `${productionRoute}/*`, `https://${productionRoute}/*`]) {
      const sharingRoute = reviewed.map((entry) =>
        entry.environment === "Staging" && !entry.template && entry.app === "app" && entry.worker === "pages"
          ? { ...entry, file: { ...entry.file, routes: [{ pattern: spelling }] } }
          : entry,
      );
      expect(findConfigIsolationIssue(sharingRoute)).toContain(`share route:${productionRoute}`);
    }
  });

  it("refuses a staging route that overlaps a production route on the same host", () => {
    const config = (environment: "Production" | "Staging", name: string, pattern: string) => ({
      path: `apps/x/wrangler/${name}.jsonc`,
      app: "x",
      worker: name,
      template: false,
      environment,
      file: { name, workers_dev: false, preview_urls: false, routes: [{ pattern }] },
    });
    const overlapping: readonly (readonly [string, string])[] = [
      ["identity.slop.cash", "identity.slop.cash/api/*"],
      ["identity.slop.cash/api/*", "identity.slop.cash"],
      ["identity.slop.cash/api/*", "identity.slop.cash/api/v1/*"],
      ["identity.slop.cash/api/*", "identity.slop.cash/api/health"],
      ["identity.slop.cash", "*.slop.cash/*"],
      ["*.slop.cash/api/*", "identity.slop.cash/api/*"],
    ];
    for (const [production, staging] of overlapping) {
      const issue = findConfigIsolationIssue([
        config("Production", "prod", production),
        config("Staging", "stag", staging),
      ]);
      expect(issue).toContain("share route:");
    }
    const separate: readonly (readonly [string, string])[] = [
      ["identity.slop.cash", "identity-staging.slop.cash/api/*"],
      ["identity.slop.cash/api/*", "identity.slop.cash/web/*"],
      ["identity.slop.cash/api/*", "identity.slop.cash/apix/*"],
      ["identity.slop.cash/API/*", "identity.slop.cash/api/*"],
      ["slop.cash", "*.slop.cash/*"],
      ["a.b.slop.cash", "*.slop.cash/*"],
      ["identity.slop.cash/api/*", "*.slop.cash/web/*"],
    ];
    for (const [production, staging] of separate) {
      const issue = findConfigIsolationIssue([
        config("Production", "prod", production),
        config("Staging", "stag", staging),
      ]);
      expect(issue).toBeUndefined();
    }
  });
});

describe("reviewed config loading", () => {
  it("loads reviewed configs written as JSONC with trailing commas", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-jsonc-test-"));
    try {
      const wranglerDir = path.join(tmpDir, "apps", "x", "wrangler");
      fs.mkdirSync(wranglerDir, { recursive: true });
      const configPath = path.join(wranglerDir, "x.staging.jsonc");
      fs.writeFileSync(
        configPath,
        [
          "{",
          '  // staging worker',
          '  "name": "x-staging",',
          '  "vars": { "SLOP_ENVIRONMENT": "staging", "NOTE": "keep ,} and // here", },',
          '  "routes": [{ "pattern": "staging.example.com", },], /* done */',
          "}",
        ].join("\n"),
        "utf8",
      );
      const reviewed = loadReviewedConfigs(tmpDir);
      expect(reviewed).toHaveLength(1);
      expect(reviewed[0]?.file.name).toBe("x-staging");
      expect(reviewed[0]?.file.vars?.NOTE).toBe("keep ,} and // here");
      fs.writeFileSync(configPath, '{"name":"x-staging","vars":{"A":1/**/2}}', "utf8");
      expect(() => loadReviewedConfigs(tmpDir)).toThrow();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("loads reviewed configs, Pages routes, and a release manifest written with a BOM", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bom-test-"));
    try {
      const wranglerDir = path.join(tmpDir, "apps", "x", "wrangler");
      fs.mkdirSync(wranglerDir, { recursive: true });
      fs.writeFileSync(
        path.join(wranglerDir, "x.staging.jsonc"),
        '\uFEFF{ "name": "x-staging", "vars": { "SLOP_ENVIRONMENT": "staging" } }',
        "utf8",
      );
      const reviewed = loadReviewedConfigs(tmpDir);
      expect(reviewed).toHaveLength(1);
      expect(reviewed[0]?.file.name).toBe("x-staging");

      const publicDir = path.join(tmpDir, "apps", "app", "public");
      fs.mkdirSync(publicDir, { recursive: true });
      fs.writeFileSync(path.join(publicDir, "_routes.json"), '\uFEFF{ "include": ["/api/*"] }', "utf8");
      expect(loadPagesRoutes(tmpDir)).toEqual(["/api/*"]);

      fs.writeFileSync(
        path.join(tmpDir, "release-manifest.json"),
        '\uFEFF{ "environment": "staging", "sourceSha": "abc" }',
        "utf8",
      );
      expect(verifyReleaseManifest(tmpDir, undefined, "staging").environment).toBe("staging");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("staging isolation for rate limits and signer stack", () => {
  it("refuses shared ratelimit namespaces and production signer settings in staging", () => {
    const reviewed = loadReviewedConfigs(rootDir);
    const sharedRateLimitConfigs = reviewed.map((entry) =>
      entry.app === "backend" && entry.worker === "identity" && entry.environment === "Staging"
        ? {
            ...entry,
            file: {
              ...entry.file,
              ratelimits: (entry.file.ratelimits ?? []).map((limit, index) =>
                index === 0 ? { ...limit, namespace_id: "81001" } : limit,
              ),
            },
          }
        : entry,
    );
    expect(findConfigIsolationIssue(sharedRateLimitConfigs)).toContain(
      "share ratelimit:81001: staging and production must never share a resource",
    );

    const stagingVars = (vars: Record<string, string>) =>
      reviewed.map((entry) =>
        entry.app === "settlement" && entry.worker === "attester" && entry.environment === "Staging"
          ? { ...entry, file: { ...entry.file, vars: { ...entry.file.vars, ...vars } } }
          : entry,
      );
    expect(findConfigIsolationIssue(stagingVars({ SIGNER_STACK: "production" }))).toContain(
      'runs staging signer stack "production"',
    );
    expect(findConfigIsolationIssue(stagingVars({ PAYMENT_NETWORK: "Base_Mainnet" }))).toContain(
      'references mainnet marker "base-mainnet"',
    );
    expect(findConfigIsolationIssue(stagingVars({ PAYMENT_NETWORK: "ethereum" }))).toContain(
      'references mainnet marker "ethereum"',
    );
    expect(
      findConfigIsolationIssue(stagingVars({ PAYMENT_NETWORKS: '["ethereum"]' })),
    ).toContain('references mainnet marker "ethereum"');
    expect(
      findConfigIsolationIssue(stagingVars({ PAYMENT_NETWORK: "ethereum-sepolia" })) ?? "",
    ).not.toContain('references mainnet marker "ethereum"');
    expect(
      findConfigIsolationIssue(
        stagingVars({ SOLANA_GENESIS_HASH: "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d" }),
      ),
    ).toContain('references mainnet marker "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d"');
    expect(findConfigIsolationIssue(stagingVars({ BASE_CHAIN_ID: "0x2105" }))).toContain(
      "references mainnet chain 0x2105",
    );
    expect(findConfigIsolationIssue(stagingVars({ BASE_CHAIN_ID: "08453" }))).toContain(
      "references mainnet chain 08453",
    );
  });
});

const SlopWorkerdStack = Alchemy.Stack(
  "SlopWorkerdDeployTest",
  {
    providers: Cloudflare.providers(),
    state: Alchemy.localState(),
  },
  Effect.gen(function* () {
    const reviewed = loadReviewedConfigs(rootDir);
    const pagesConfig = findReviewedConfig(reviewed, "app", "pages", "Staging");
    const identityConfig = findReviewedConfig(reviewed, "backend", "identity", "Staging");
    const notifyConfig = findReviewedConfig(reviewed, "operations", "notify", "Staging");
    const backupConfig = findReviewedConfig(reviewed, "operations", "backup", "Staging");
    const sandboxConfig = findReviewedConfig(reviewed, "security", "sandbox", "Staging");
    const repoAccessConfig = findReviewedConfig(reviewed, "slopbot", "slopbot", "Staging");

    const scriptFor = (cfg: typeof identityConfig): string => {
      if (!cfg.file.main) throw new Error(`${cfg.path} missing main`);
      const scriptPath = path.resolve(rootDir, path.dirname(cfg.path), cfg.file.main);
      if (!fs.existsSync(scriptPath)) {
        throw new Error(`Missing built worker ${scriptPath}: run pnpm all build first`);
      }
      return scriptPath;
    };

    const slopDb = yield* Cloudflare.D1.Database("TestSlopDb", {
      name: `slop-${testStage}`,
    });
    const publicData = yield* Cloudflare.R2.Bucket("TestPublicData", {
      name: `slop-public-data-${testStage}`,
    });
    const privateTraces = yield* Cloudflare.R2.Bucket("TestPrivateTraces", {
      name: `slop-traces-${testStage}`,
    });
    const securityReports = yield* Cloudflare.R2.Bucket("TestSecurityReports", {
      name: `slop-security-reports-${testStage}`,
    });
    const vettingEvidence = yield* Cloudflare.R2.Bucket("TestVettingEvidence", {
      name: `slop-evidence-${testStage}`,
    });
    const vettingBackups = yield* Cloudflare.R2.Bucket("TestVettingBackups", {
      name: `slop-backups-${testStage}`,
    });
    const backupDlq = yield* Cloudflare.Queues.Queue("TestBackupDlq", {
      name: `slop-backup-dlq-${testStage}`,
    });
    const backupQueue = yield* Cloudflare.Queues.Queue("TestBackupQueue", {
      name: `slop-backup-${testStage}`,
    });
    const adminEmail = yield* Cloudflare.Email.SendEmail("ADMIN_EMAIL");

    const backup = yield* Cloudflare.Worker("TestBackup", {
      name: `slop-backup-${testStage}`,
      main: scriptFor(backupConfig),
      bundle: false,
      workersDev: true,
      compatibility: { date: backupConfig.file.compatibility_date ?? "2026-07-30" },
      env: {
        ...(backupConfig.file.vars ?? {}),
        EVIDENCE_DATABASE: slopDb,
        EVIDENCE_SOURCE: vettingEvidence,
        EVIDENCE_BACKUPS: vettingBackups,
        EVIDENCE_BACKUP_QUEUE: backupQueue,
      },
    });

    yield* Cloudflare.Queues.Consumer("TestBackupConsumer", {
      queueId: backupQueue.queueId,
      scriptName: backup.workerName,
      deadLetterQueue: backupDlq.queueName,
      settings: { batchSize: 1, maxRetries: 5, retryDelay: 60, maxConcurrency: 1 },
    });

    const sandboxScriptPath = sandboxConfig.file.main
      ? path.resolve(rootDir, path.dirname(sandboxConfig.path), sandboxConfig.file.main)
      : undefined;
    const sandbox =
      sandboxScriptPath && fs.existsSync(sandboxScriptPath)
        ? yield* Cloudflare.Worker("TestSandbox", {
            name: `slop-sandbox-${testStage}`,
            main: sandboxScriptPath,
            bundle: false,
            workersDev: true,
            compatibility: {
              date: sandboxConfig.file.compatibility_date ?? "2026-07-30",
              ...(sandboxConfig.file.compatibility_flags
                ? { flags: [...sandboxConfig.file.compatibility_flags] }
                : {}),
            },
            env: {
              ...(sandboxConfig.file.vars ?? {}),
              RUNNER: Cloudflare.DurableObject("OfflineSandbox", { storage: "sqlite" }),
            },
          })
        : undefined;

    const repoAccess = yield* Cloudflare.Worker("TestRepoAccess", {
      name: `slop-repo-access-${testStage}`,
      main: scriptFor(repoAccessConfig),
      bundle: false,
      workersDev: true,
      compatibility: { date: repoAccessConfig.file.compatibility_date ?? "2026-07-30" },
      env: {
        ...(repoAccessConfig.file.vars ?? {}),
        SLOPBOT_DB: slopDb,
        ...(sandbox
          ? { VALUE_MERGE_VERIFIER: Cloudflare.WorkerEntrypoint(sandbox, "MergeVerifier") }
          : {}),
      },
    });

    const notify = yield* Cloudflare.Worker("TestNotify", {
      name: `slop-notify-${testStage}`,
      main: scriptFor(notifyConfig),
      bundle: false,
      workersDev: true,
      compatibility: { date: notifyConfig.file.compatibility_date ?? "2026-07-30" },
      env: {
        ...(notifyConfig.file.vars ?? {}),
        SLOP_ENVIRONMENT: "local",
        SLOP_DB: slopDb,
        SLOPBOT: repoAccess,
        ADMIN_EMAIL: adminEmail,
      },
    });

    const identity = yield* Cloudflare.Worker("TestIdentity", {
      name: `slop-identity-${testStage}`,
      main: scriptFor(identityConfig),
      bundle: false,
      workersDev: true,
      compatibility: { date: identityConfig.file.compatibility_date ?? "2026-07-30" },
      env: {
        ...(identityConfig.file.vars ?? {}),
        SLOP_ENVIRONMENT: "local",
        IDENTITY_ALLOW_LOOPBACK: "1",
        IDENTITY_PUBLIC_ORIGIN: "http://127.0.0.1:8787",
        GITHUB_APP_CLIENT_ID: "local-test-github-client-id",
        GITHUB_APP_CLIENT_SECRET: "local-test-github-client-secret",
        IDENTITY_STATE_KEY: Buffer.alloc(32, 1).toString("base64url"),
        IDENTITY_ASSERTION_KEY: Buffer.alloc(32, 2).toString("base64url"),
        IDENTITY_DB: slopDb,
        REPORTING_READINESS: Cloudflare.WorkerEntrypoint(
          repoAccess,
          "ReportingReadinessRefresher",
        ),
        SLOP_NOTIFY: notify,
        IDENTITY_START_LIMITER: Cloudflare.Workers.RateLimit("IDENTITY_START_LIMITER", {
          namespaceId: 81001,
          simple: { limit: 60, period: 60 },
        }),
        IDENTITY_POLL_LIMITER: Cloudflare.Workers.RateLimit("IDENTITY_POLL_LIMITER", {
          namespaceId: 81002,
          simple: { limit: 600, period: 60 },
        }),
      },
    });

    const assets = hashAssetDirectory(appDistDir);
    const runWorkerFirst = loadPagesRoutes(rootDir);
    const site = yield* Cloudflare.Worker("TestSite", {
      name: `slop-site-${testStage}`,
      main: path.join(appDistDir, "_worker.js"),
      bundle: false,
      workersDev: true,
      compatibility: { date: pagesConfig.file.compatibility_date ?? "2026-07-30" },
      assets: {
        directory: assets.directory,
        hash: assets.hash,
        notFoundHandling: "single-page-application",
        runWorkerFirst: [...runWorkerFirst],
      },
      env: {
        ...(pagesConfig.file.vars ?? {}),
        SLOP_ENVIRONMENT: "local",
        SLOP_DB: slopDb,
        PUBLIC_DATA: publicData,
        PRIVATE_TRACES: privateTraces,
        SECURITY_REPORTS: securityReports,
        VETTING_EVIDENCE: vettingEvidence,
        SLOP_IDENTITY: identity,
        SLOPBOT: repoAccess,
        SLOPBOT_VALUE_IMPORT: Cloudflare.WorkerEntrypoint(
          repoAccess,
          "HistoricalValuePublisher",
        ),
        ...(sandbox ? { VETTING_SANDBOX: sandbox } : {}),
        SLOP_NOTIFY: notify,
      },
    });

    const traceExportProbe = yield* Cloudflare.Worker("TestTraceExportProbe", {
      name: `slop-trace-export-probe-${testStage}`,
      main: bucketProbeScript,
      bundle: false,
      workersDev: true,
      compatibility: { date: pagesConfig.file.compatibility_date ?? "2026-07-30" },
      env: {
        BUCKET: privateTraces,
      },
    });

    const securityReportsProbe = yield* Cloudflare.Worker("TestSecurityReportsProbe", {
      name: `slop-security-reports-probe-${testStage}`,
      main: bucketProbeScript,
      bundle: false,
      workersDev: true,
      compatibility: { date: pagesConfig.file.compatibility_date ?? "2026-07-30" },
      env: {
        BUCKET: securityReports,
        SLOP_DB: slopDb,
      },
    });

    return {
      siteUrl: site.url,
      identityUrl: identity.url,
      notifyUrl: notify.url,
      backupUrl: backup.url,
      traceExportProbeUrl: traceExportProbe.url,
      securityReportsProbeUrl: securityReportsProbe.url,
      assetHash: assets.hash,
    };
  }),
);

const { test, beforeAll, afterAll, deploy, destroy } = Test.make({
  providers: Cloudflare.providers(),
  dev: true,
  stage: testStage,
});

const deployed = beforeAll(
  deploy(SlopWorkerdStack).pipe(
    Effect.tap((outputs) =>
      Effect.promise(async () => {
        const probeUrl = outputs?.securityReportsProbeUrl;
        if (!probeUrl) {
          throw new Error("Missing local workerd URL for database migrations");
        }
        await migrateTestDatabase(probeUrl);
      }),
    ),
  ),
);
afterAll(destroy(SlopWorkerdStack));

test(
  "boots prebuilt Slop site, identity, notify, and backup workers offline in local workerd",
  Effect.gen(function* () {
    const outputs = yield* deployed;
    const siteUrl = outputs?.siteUrl;
    const identityUrl = outputs?.identityUrl;
    expect(siteUrl).toMatch(/^http:\/\/(?:localhost|127\.0\.0\.1):/);
    expect(identityUrl).toMatch(/^http:\/\/(?:localhost|127\.0\.0\.1):/);
    if (!siteUrl || !identityUrl) {
      throw new Error("Missing local workerd URLs from deployed stack");
    }

    const globalSkillsIndex: unknown = JSON.parse(
      fs.readFileSync(path.join(appDistDir, ".well-known/agent-skills/index.json"), "utf8"),
    );
    const siteReceipt = yield* Effect.promise(() =>
      verifyDeploymentEndpoints(
        siteUrl,
        [
          { path: "/", expectedStatus: 200, bodyIncludes: ["slop.cash"] },
          { path: "/SKILL.md", expectedStatus: 200, bodyIncludes: ["slop"] },
          {
            path: "/.well-known/agent-skills/index.json",
            expectedStatus: 200,
            expectJson: (parsed) => isDeepStrictEqual(parsed, globalSkillsIndex),
          },
          {
            path: "/api/v1/pool-funding",
            method: "POST",
            expectedStatus: 405,
            expectJson: (parsed) =>
              typeof parsed === "object" &&
              parsed !== null &&
              "error" in parsed &&
              (parsed as { readonly error?: unknown }).error === "method_not_allowed",
          },
        ],
        { assetHash: outputs.assetHash },
      ),
    );
    expect(siteReceipt.ok).toBe(true);
    expect(siteReceipt.probes).toHaveLength(4);

    const identityReceipt = yield* Effect.promise(() =>
      verifyDeploymentEndpoints(
        identityUrl,
        [
          {
            path: "/v1/oauth/authorize",
            expectedStatus: 400,
            expectJson: (parsed) =>
              typeof parsed === "object" &&
              parsed !== null &&
              "error" in parsed &&
              (parsed as { readonly error?: unknown }).error === "https_required",
          },
        ],
        {},
      ),
    );
    expect(identityReceipt.ok).toBe(true);
  }),
);

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function runSql(
  probeUrl: string,
  statements: ReadonlyArray<string | { readonly sql: string; readonly params?: ReadonlyArray<unknown> }>,
): Promise<void> {
  const response = await fetch(`${probeUrl}/sql`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ statements }),
  });
  if (!response.ok) {
    throw new Error(`Probe /sql failed with ${String(response.status)}: ${await response.text()}`);
  }
}

async function migrateTestDatabase(probeUrl: string): Promise<void> {
  const migrationsDir = path.join(rootDir, "migrations");
  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  const allStatements = migrationFiles.flatMap((file) =>
    splitSqlStatements(fs.readFileSync(path.join(migrationsDir, file), "utf8")),
  );
  const batchSize = 40;
  for (let i = 0; i < allStatements.length; i += batchSize) {
    await runSql(probeUrl, allStatements.slice(i, i + batchSize));
  }
}

async function listBucketKeys(probeUrl: string): Promise<readonly string[]> {
  const response = await fetch(`${probeUrl}/list`);
  if (!response.ok) {
    throw new Error(`Probe /list failed with ${String(response.status)}: ${await response.text()}`);
  }
  const parsed = (await response.json()) as { readonly keys: readonly string[] };
  return parsed.keys;
}

test(
  "isolates private traces from security reports so the trace export bucket binding cannot list or read any security report",
  Effect.gen(function* () {
    const outputs = yield* deployed;
    const siteUrl = outputs?.siteUrl;
    const traceExportProbeUrl = outputs?.traceExportProbeUrl;
    const securityReportsProbeUrl = outputs?.securityReportsProbeUrl;
    if (!siteUrl || !traceExportProbeUrl || !securityReportsProbeUrl) {
      throw new Error("Missing local workerd URLs for bucket isolation test");
    }

    yield* Effect.promise(async () => {
      const seededAt = "2026-01-01T00:00:00.000Z";
      const projectId = "bucket-isolation-fixture";
      const repository = "member-701/vault";
      const commitSha = "0123456789abcdef0123456789abcdef01234567";
      const reporterGithubId = "18633264";
      const sessionToken = "deploy-bucket-isolation-session-token-000000000001";
      const maintainer = { githubId: "701", githubLogin: "member-701" };
      const manifest = JSON.stringify({
        schemaVersion: "1",
        id: projectId,
        slug: projectId,
        name: "Bucket isolation fixture",
        eyebrow: "Open-source project",
        headline: "A vault with a private security program.",
        description: "A vault with a private security program.",
        listingTier: "community",
        status: "active",
        steward: {
          displayName: maintainer.githubLogin,
          kind: "individual",
          github: {
            actorId: maintainer.githubId,
            nodeId: "U_701",
            login: maintainer.githubLogin,
            type: "User",
            profileUrl: "https://github.com/member-701",
          },
          website: null,
        },
        authority: {
          state: "unverified",
          reason: "missing-repository-proof",
          role: "project-steward",
          repositoryId: "1001",
          repositoryNodeId: "R_1001",
          proof: null,
        },
        terms: {
          revision: "draft-1",
          effectiveAt: seededAt,
          paymentTransfersIp: false,
          retroactive: false,
          receiptPolicy: { state: "pending-authority-activation", activatedAt: null, bindings: [] },
          copyright: {
            model: "unknown",
            claimedLegalHolder: null,
            notice: null,
            legalCapacity: null,
            governanceResolution: null,
          },
          repositoryLicense: {
            state: "verified",
            spdx: "MIT",
            url: `https://github.com/${repository}/blob/${commitSha}/LICENSE`,
            commitSha,
            fileSha256: sha256Hex("MIT license\n"),
          },
          inbound: {
            mode: "unknown",
            termsUrl: null,
            commitSha: null,
            fileSha256: null,
            version: null,
            acceptance: null,
          },
          assignment: null,
          externalPrize: null,
        },
        repositories: [
          {
            id: repository,
            displayName: repository,
            githubUrl: `https://github.com/${repository}`,
            description: "Vault repository.",
            integrationBranch: "main",
          },
        ],
        skill: {
          id: `contribute-to-${projectId}`,
          publishAtRoot: false,
          sourcePath: "skills/project-contributor-template",
          publicPath: `/projects/${projectId}/skill.md`,
        },
        reviewSkill: {
          id: `review-${projectId}-contributions`,
          sourcePath: "skills/project-reviewer-template",
        },
        rewardAsset: {
          network: "base",
          kind: "stablecoin",
          address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
          symbol: "USDC",
          decimals: 6,
          chainId: "8453",
          cluster: null,
          verifiedAt: seededAt,
        },
        reward: {
          kind: "monthly-pool",
          currency: "USDC",
          chain: "base",
          rewardStartAt: seededAt,
          cycle: "calendar-month-utc",
          monthlyCapMinor: "1000000000",
          monthlyCapDisplay: "$1,000",
          committedMinor: "0",
          paymentMode: "disabled",
          feeBasisPoints: 100,
          unusedFunds: "rollover-without-cap-increase",
          fundingState: "pledged",
        },
        funding: {
          mode: "direct-noncustodial",
          disclosure: "Funds go directly to the project wallet. Slop does not hold or recover funds.",
          recordsPath: `funding/${projectId}`,
          addresses: [],
        },
        modelPolicy: { mode: "open-declared", disclosureRequired: true },
        links: {
          repository: `https://github.com/${repository}`,
          issues: `https://github.com/${repository}/issues`,
        },
        securityBounty: {
          status: "open",
          eligibility: "in-scope-security",
          fundingPolicy: "after-approval",
          amount: { grossMinor: "1000000", currency: "USDC", decimals: 6, network: "base" },
          capacity: { awards: 3, closesAt: null, exhaustionRule: "close" },
          approvers: { technical: [maintainer], financial: [maintainer], dispute: [] },
          intake: { kind: "github-private-vulnerability-reporting", repository },
          sponsor: { githubId: null, name: "Slop" },
          responseTargets: { acknowledgeHours: 24, triageBusinessDays: 3, updateIntervalDays: 7 },
        },
      });
      const manifestSha = sha256Hex(manifest);
      const expiresAt = new Date(Date.now() + 3_600_000).toISOString();

      await runSql(securityReportsProbeUrl, [
        {
          sql: "INSERT OR IGNORE INTO points_members (actor_id, github_id, login, joined_at, public, welcome) VALUES (?, ?, ?, ?, 1, 5)",
          params: [`actor-${reporterGithubId}`, reporterGithubId, `member-${reporterGithubId}`, seededAt],
        },
        {
          sql: "INSERT OR IGNORE INTO points_sessions (token_hash, actor_id, expires_at) VALUES (?, ?, ?)",
          params: [sha256Hex(sessionToken), `actor-${reporterGithubId}`, expiresAt],
        },
        {
          sql: "INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, actor_github_id, actor_github_login, created_at) VALUES (?, 1, ?, ?, 'Seeded', ?, ?, ?)",
          params: [projectId, manifest, manifestSha, maintainer.githubId, maintainer.githubLogin, seededAt],
        },
        {
          sql: "INSERT INTO projects (id, status, revision, manifest, manifest_sha256, created_at, updated_at, source_application_id, referrer_github_id, referrer_github_login) VALUES (?, 'active', 1, ?, ?, ?, ?, NULL, NULL, NULL)",
          params: [projectId, manifest, manifestSha, seededAt, seededAt],
        },
        {
          sql: "INSERT INTO project_repositories (repository_key, project_id) VALUES (?, ?)",
          params: [repository, projectId],
        },
      ]);

      const reportPayload = {
        summary: "Isolated security report fixture",
        description: "A secret vulnerability report that must never be readable from the private traces bucket.",
        severity: "high",
      };
      const siteOrigin = new URL(siteUrl).origin;
      const submitted = await fetch(`${siteUrl}/api/v1/security-submissions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: siteOrigin,
          cookie: `__Host-slop_points=${sessionToken}`,
        },
        body: JSON.stringify({
          projectId,
          idempotencyKey: "deploy-bucket-isolation-key-0001",
          origin: "slop",
          report: reportPayload,
        }),
      });
      const submittedBody = await submitted.text();
      expect(submitted.status, submittedBody).toBe(201);
      const parsedSubmission = JSON.parse(submittedBody) as { readonly submission: { readonly id: string } };
      const submissionId = parsedSubmission.submission.id;
      const reportBody = JSON.stringify(reportPayload);
      const reportKey = `security-reports/${submissionId}/1-${sha256Hex(reportBody)}.json`;

      const reportKeys = await listBucketKeys(securityReportsProbeUrl);
      expect(reportKeys).toContain(reportKey);
      const reportReadFromReportsBucket = await fetch(
        `${securityReportsProbeUrl}/read?key=${encodeURIComponent(reportKey)}`,
      );
      expect(reportReadFromReportsBucket.status).toBe(200);
      expect(await reportReadFromReportsBucket.text()).toBe(reportBody);

      const traceBody = JSON.stringify({ kind: "trace-fixture", ok: true });
      const traceDigest = sha256Hex(traceBody);
      const traceKey = `traces/sha256/${traceDigest.slice(0, 2)}/${traceDigest}`;
      const tracePut = await fetch(`${traceExportProbeUrl}/object?key=${encodeURIComponent(traceKey)}`, {
        method: "PUT",
        body: traceBody,
      });
      expect(tracePut.status).toBe(201);

      const traceExportKeys = await listBucketKeys(traceExportProbeUrl);
      expect(traceExportKeys).toContain(traceKey);
      expect(traceExportKeys).not.toContain(reportKey);
      expect(traceExportKeys.filter((key) => key.startsWith("security-reports/"))).toEqual([]);

      const traceReadReport = await fetch(
        `${traceExportProbeUrl}/read?key=${encodeURIComponent(reportKey)}`,
      );
      expect(traceReadReport.status).toBe(404);

      const traceReadTrace = await fetch(
        `${traceExportProbeUrl}/read?key=${encodeURIComponent(traceKey)}`,
      );
      expect(traceReadTrace.status).toBe(200);
      expect(await traceReadTrace.text()).toBe(traceBody);

      const reportsBucketReadTrace = await fetch(
        `${securityReportsProbeUrl}/read?key=${encodeURIComponent(traceKey)}`,
      );
      expect(reportsBucketReadTrace.status).toBe(404);
    });
  }),
);
