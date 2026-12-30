import { Buffer } from "node:buffer";
import { spawnSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import {
  hashAssetDirectory,
  resolveStage,
  verifyDeploymentEndpoints,
  type EndpointCheck,
} from "vibestack/alchemy";
import {
  assertSlopStageIsolation,
  attesterLogicalId,
  findReviewedConfig,
  findServiceBinding,
  IDENTITY_DOMAINS,
  isServiceReleaseEnabled,
  loadPagesRoutes,
  loadReviewedConfigs,
  selectAttesterConfigs,
  SITE_ORIGINS,
  verifyPinnedMigrationLedger,
  verifyReleaseManifest,
  type ReviewedConfig,
  type ReviewedQueueConsumer,
  type SlopEnvironment,
} from "./deploy/catalog.ts";
import { resolveSlopStateLayer } from "./deploy/state.ts";

const rootDir = import.meta.dirname;
const appDistDir = path.join(rootDir, "apps/app/dist");

function resolveWorkerScript(config: ReviewedConfig): string {
  const mainRel = config.file.main;
  if (!mainRel) {
    throw new Error(`${config.path} does not declare a Worker main script`);
  }
  return path.resolve(rootDir, path.dirname(config.path), mainRel);
}

function workerCompatibility(config: ReviewedConfig): {
  readonly date?: string;
  readonly flags?: string[];
} {
  return {
    ...(config.file.compatibility_date ? { date: config.file.compatibility_date } : {}),
    ...(config.file.compatibility_flags && config.file.compatibility_flags.length > 0
      ? { flags: [...config.file.compatibility_flags] }
      : {}),
  };
}

function workerObservability(config: ReviewedConfig): {
  readonly enabled: boolean;
  readonly logs?: { readonly enabled: boolean; readonly invocationLogs: boolean };
} {
  const enabled = config.file.observability?.enabled ?? false;
  if (!enabled) return { enabled: false };
  return {
    enabled: true,
    logs: {
      enabled: true,
      invocationLogs: config.file.observability?.logs?.invocation_logs ?? false,
    },
  };
}

const localIdentityVars: Readonly<Record<string, string>> = {
  SLOP_ENVIRONMENT: "local",
  IDENTITY_ALLOW_LOOPBACK: "1",
  IDENTITY_PUBLIC_ORIGIN: "http://127.0.0.1:8787",
  GITHUB_APP_CLIENT_ID: "local-dev-github-client-id",
  GITHUB_APP_CLIENT_SECRET: "local-dev-github-client-secret",
  IDENTITY_STATE_KEY: Buffer.alloc(32, 1).toString("base64url"),
  IDENTITY_ASSERTION_KEY: Buffer.alloc(32, 2).toString("base64url"),
};

let cachedLocalSlopbotPrivateKey: string | undefined;

function localSlopbotPrivateKey(): string {
  const configured = process.env.SLOPBOT_APP_PRIVATE_KEY?.trim();
  if (configured) return configured;
  cachedLocalSlopbotPrivateKey ??= generateKeyPairSync("rsa", { modulusLength: 2048 })
    .privateKey.export({ format: "pem", type: "pkcs8" })
    .toString();
  return cachedLocalSlopbotPrivateKey;
}

function localSlopbotVars(): Record<string, string> {
  const vars: Record<string, string> = {
    SLOPBOT_APP_ID: process.env.SLOPBOT_APP_ID?.trim() || "1001",
    SLOPBOT_APP_PRIVATE_KEY: localSlopbotPrivateKey(),
    SLOPBOT_APP_USER_ID: process.env.SLOPBOT_APP_USER_ID?.trim() || "41000001",
    SLOPBOT_WEBHOOK_SECRET: process.env.SLOPBOT_WEBHOOK_SECRET?.trim() || "local-dev-slopbot-webhook-secret",
    SLOPBOT_ORBIO_FALLBACK: process.env.SLOPBOT_ORBIO_FALLBACK?.trim() || "on",
    CARD_MODE: process.env.CARD_MODE?.trim() || "off",
    CARD_PILOT_REPOSITORIES: process.env.CARD_PILOT_REPOSITORIES?.trim() || "",
    SUBMISSION_FEE_MODE: process.env.SUBMISSION_FEE_MODE?.trim() || "live",
    HUMAN_CHECKS_MODE: process.env.HUMAN_CHECKS_MODE?.trim() || "off",
    OPERATOR_FEED_TOKEN: process.env.OPERATOR_FEED_TOKEN?.trim() || "local-dev-operator-token-0123456789",
  };
  for (const key of [
    "GITHUB_API_BASE_URL",
    "ORBIO_BASE_URL",
    "SURPLUS_BASE_URL",
    "ORBIO_API_KEY",
    "SURPLUS_API_KEY",
  ] as const) {
    const value = process.env[key]?.trim();
    if (value) vars[key] = value;
  }
  return vars;
}

function workerVars(
  config: ReviewedConfig,
  extra: Readonly<Record<string, string>> = {},
): Record<string, string> {
  return {
    ...(config.file.vars ?? {}),
    ...extra,
  };
}

function buildLiveChecks(includeSkillDiscovery: boolean): readonly EndpointCheck[] {
  return [
    { path: "/", expectedStatus: 200 },
    { path: "/SKILL.md", expectedStatus: 200 },
    ...(includeSkillDiscovery
      ? [{ path: "/.well-known/agent-skills/index.json", expectedStatus: 200 } satisfies EndpointCheck]
      : []),
  ];
}

const PublishPagesRelease = Alchemy.Action(
  "PublishPagesRelease",
  (input: {
    readonly stage: string;
    readonly environment: "staging" | "production";
    readonly projectName: string;
    readonly workerNames: readonly string[];
    readonly assetHash: string;
    readonly manifestSha256: string;
    readonly bundleDir: string;
    readonly receiptsDir: string;
    readonly execute: boolean;
  }) =>
    Effect.tryPromise(async () => {
      if (!input.execute) {
        return {
          published: false,
          mode: "planned-only" as const,
          projectName: input.projectName,
          workerCount: input.workerNames.length,
          assetHash: input.assetHash,
          manifestSha256: input.manifestSha256,
        };
      }
      if (!input.bundleDir || !input.receiptsDir) {
        throw new Error(
          "SLOP_ALCHEMY_PAGES_PUBLISH=1 requires SLOP_RELEASE_BUNDLE and SLOP_RELEASE_RECEIPTS to preserve source-bound release invariants",
        );
      }
      const opsMain = path.join(input.bundleDir, "apps/operations/dist/programs/main.js");
      const result = spawnSync(
        process.execPath,
        [opsMain, "release", "publish", input.environment, input.bundleDir, input.receiptsDir, rootDir],
        {
          cwd: rootDir,
          encoding: "utf8",
          env: process.env,
          stdio: "pipe",
        },
      );
      if (result.error) throw result.error;
      if ((result.status ?? 1) !== 0) {
        throw new Error(
          `Source-bound Pages release publish exited ${String(result.status ?? 1)}: ${(result.stderr || result.stdout).slice(-500)}`,
        );
      }
      return {
        published: true,
        mode: "source-bound-release" as const,
        projectName: input.projectName,
        workerCount: input.workerNames.length,
        assetHash: input.assetHash,
        manifestSha256: input.manifestSha256,
      };
    }),
);

const IDENTITY_REFUSALS: readonly string[] = ["invalid_request", "https_required"];

function identityCheck(): EndpointCheck {
  return {
    path: "/v1/oauth/authorize",
    expectedStatus: 400,
    expectJson: (parsed) =>
      typeof parsed === "object" &&
      parsed !== null &&
      "error" in parsed &&
      IDENTITY_REFUSALS.some((code) => parsed.error === code)
        ? true
        : `expected an identity refusal (${IDENTITY_REFUSALS.join(", ")}), got ${JSON.stringify(parsed).slice(0, 200)}`,
  };
}

const VerifySlopDeployment = Alchemy.Action(
  "VerifySlopDeployment",
  (input: {
    readonly url: string | undefined;
    readonly identityUrl: string | undefined;
    readonly identityWorkerName: string;
    readonly publicationRef: string;
    readonly assetHash: string;
    readonly commitSha: string | undefined;
    readonly localMode: boolean;
  }) =>
    Effect.tryPromise(async () => {
      if (!input.url) throw new Error("Deployed site did not return a URL");
      const siteReceipt = await verifyDeploymentEndpoints(
        input.url,
        buildLiveChecks(!input.localMode),
        {
          assetHash: input.assetHash,
          ...(input.commitSha ? { commitSha: input.commitSha } : {}),
        },
      );
      const identityReceipt = input.identityUrl
        ? await verifyDeploymentEndpoints(
            input.identityUrl,
            [identityCheck()],
            {},
          )
        : undefined;
      return {
        verified: siteReceipt.ok && (identityReceipt === undefined || identityReceipt.ok),
        identityWorkerName: input.identityWorkerName,
        publicationRef: input.publicationRef,
        siteReceipt,
        ...(identityReceipt ? { identityReceipt } : {}),
      };
    }),
);

interface StackContext {
  readonly stageTarget: ReturnType<typeof resolveStage>;
  readonly reviewed: readonly ReviewedConfig[];
  readonly isProduction: boolean;
  readonly isLocal: boolean;
  readonly tier: SlopEnvironment;
  readonly envName: "production" | "staging";
}

function queueConsumerSettings(
  consumer: ReviewedQueueConsumer | undefined,
): Cloudflare.Queues.ConsumerSettings | undefined {
  if (!consumer) return undefined;
  return {
    ...(consumer.max_batch_size !== undefined ? { batchSize: consumer.max_batch_size } : {}),
    ...(consumer.max_batch_timeout !== undefined
      ? { maxWaitTimeMs: consumer.max_batch_timeout * 1000 }
      : {}),
    ...(consumer.max_retries !== undefined ? { maxRetries: consumer.max_retries } : {}),
    ...(consumer.retry_delay !== undefined ? { retryDelay: consumer.retry_delay } : {}),
    ...(consumer.max_concurrency !== undefined ? { maxConcurrency: consumer.max_concurrency } : {}),
  };
}

function provisionDataResources(ctx: StackContext) {
  return Effect.gen(function* () {
    const pagesConfig = findReviewedConfig(ctx.reviewed, "app", "pages", ctx.tier);
    const backupConfig = findReviewedConfig(ctx.reviewed, "operations", "backup", ctx.tier);

    const dbName = ctx.isLocal
      ? `slop-${ctx.stageTarget.stage}`
      : (pagesConfig.file.d1_databases?.[0]?.database_name ??
        (ctx.isProduction ? "slop-private" : "slop-staging"));
    const slopDb = yield* Cloudflare.D1.Database("SlopDb", {
      name: dbName,
    }).pipe(Alchemy.AdoptPolicy.adopt(true), Alchemy.RemovalPolicy.retain());

    const publicDataBucketName = ctx.isLocal
      ? `slop-public-data-${ctx.stageTarget.stage}`
      : (pagesConfig.file.r2_buckets?.find((b) => b.binding === "PUBLIC_DATA")?.bucket_name ??
        (ctx.isProduction ? "slop-public-data" : "slop-staging-public-data"));
    const tracesBucketName = ctx.isLocal
      ? `slop-traces-${ctx.stageTarget.stage}`
      : (pagesConfig.file.r2_buckets?.find((b) => b.binding === "PRIVATE_TRACES")?.bucket_name ??
        (ctx.isProduction ? "slop-private-traces" : "slop-staging-traces"));
    const blogMediaBucketName = ctx.isLocal
      ? `slop-blog-media-${ctx.stageTarget.stage}`
      : (pagesConfig.file.r2_buckets?.find((b) => b.binding === "BLOG_MEDIA")?.bucket_name ??
        (ctx.isProduction ? "slop-blog-media" : "slop-staging-blog-media"));
    const securityReportsBucketName = ctx.isLocal
      ? `slop-security-reports-${ctx.stageTarget.stage}`
      : (pagesConfig.file.r2_buckets?.find((b) => b.binding === "SECURITY_REPORTS")?.bucket_name ??
        (ctx.isProduction ? "slop-security-reports" : "slop-staging-security-reports"));
    const evidenceBucketName = ctx.isLocal
      ? `slop-evidence-${ctx.stageTarget.stage}`
      : (pagesConfig.file.r2_buckets?.find((b) => b.binding === "VETTING_EVIDENCE")?.bucket_name ??
        (ctx.isProduction ? "slop-vetting-evidence" : "slop-staging-vetting-evidence"));
    const backupsBucketName = ctx.isLocal
      ? `slop-evidence-backups-${ctx.stageTarget.stage}`
      : (backupConfig.file.r2_buckets?.find((b) => b.binding === "EVIDENCE_BACKUPS")?.bucket_name ??
        (ctx.isProduction
          ? "slop-vetting-evidence-backups"
          : "slop-staging-vetting-evidence-backups"));

    const publicData = yield* Cloudflare.R2.Bucket("PublicData", {
      name: publicDataBucketName,
    }).pipe(Alchemy.AdoptPolicy.adopt(true), Alchemy.RemovalPolicy.retain());
    const privateTraces = yield* Cloudflare.R2.Bucket("PrivateTraces", {
      name: tracesBucketName,
    }).pipe(Alchemy.AdoptPolicy.adopt(true), Alchemy.RemovalPolicy.retain());
    const blogMedia = yield* Cloudflare.R2.Bucket("BlogMedia", {
      name: blogMediaBucketName,
    }).pipe(Alchemy.AdoptPolicy.adopt(true), Alchemy.RemovalPolicy.retain());
    const securityReports = yield* Cloudflare.R2.Bucket("SecurityReports", {
      name: securityReportsBucketName,
    }).pipe(Alchemy.AdoptPolicy.adopt(true), Alchemy.RemovalPolicy.retain());
    const vettingEvidence = yield* Cloudflare.R2.Bucket("VettingEvidence", {
      name: evidenceBucketName,
    }).pipe(Alchemy.AdoptPolicy.adopt(true), Alchemy.RemovalPolicy.retain());
    const vettingEvidenceBackups = yield* Cloudflare.R2.Bucket("VettingEvidenceBackups", {
      name: backupsBucketName,
    }).pipe(Alchemy.AdoptPolicy.adopt(true), Alchemy.RemovalPolicy.retain());

    const backupQueueName = ctx.isLocal
      ? `slop-backup-${ctx.stageTarget.stage}`
      : (backupConfig.file.queues?.producers?.[0]?.queue ??
        (ctx.isProduction ? "slop-vetting-backup" : "slop-staging-vetting-backup"));
    const backupDlqName = ctx.isLocal
      ? `slop-backup-dlq-${ctx.stageTarget.stage}`
      : (backupConfig.file.queues?.consumers?.[0]?.dead_letter_queue ??
        (ctx.isProduction ? "slop-vetting-backup-failed" : "slop-staging-vetting-backup-failed"));

    const backupDlq = yield* Cloudflare.Queues.Queue("VettingBackupDlq", {
      name: backupDlqName,
    }).pipe(Alchemy.AdoptPolicy.adopt(true), Alchemy.RemovalPolicy.retain());
    const backupQueue = yield* Cloudflare.Queues.Queue("VettingBackupQueue", {
      name: backupQueueName,
    }).pipe(Alchemy.AdoptPolicy.adopt(true), Alchemy.RemovalPolicy.retain());
    const adminEmail = yield* Cloudflare.Email.SendEmail("ADMIN_EMAIL");

    return {
      slopDb,
      publicData,
      privateTraces,
      blogMedia,
      securityReports,
      vettingEvidence,
      vettingEvidenceBackups,
      backupDlq,
      backupQueue,
      adminEmail,
    };
  });
}

function provisionCoreWorkers(
  ctx: StackContext,
  data: Effect.Success<ReturnType<typeof provisionDataResources>>,
) {
  return Effect.gen(function* () {
    const identityConfig = findReviewedConfig(ctx.reviewed, "backend", "identity", ctx.tier);
    const notifyConfig = findReviewedConfig(ctx.reviewed, "operations", "notify", ctx.tier);
    const backupConfig = findReviewedConfig(ctx.reviewed, "operations", "backup", ctx.tier);
    const sandboxConfig = findReviewedConfig(ctx.reviewed, "security", "sandbox", ctx.tier);
    const slopbotConfig = findReviewedConfig(ctx.reviewed, "slopbot", "slopbot", ctx.isLocal ? "Production" : ctx.tier);

    const backupWorker = yield* Cloudflare.Worker("VettingBackup", {
      name: ctx.isLocal ? `slop-backup-${ctx.stageTarget.stage}` : backupConfig.file.name,
      main: resolveWorkerScript(backupConfig),
      bundle: false,
      workersDev: ctx.isLocal,
      compatibility: workerCompatibility(backupConfig),
      observability: workerObservability(backupConfig),
      ...(!ctx.isLocal && backupConfig.file.triggers?.crons
        ? { crons: [...backupConfig.file.triggers.crons] }
        : {}),
      env: {
        ...workerVars(backupConfig),
        EVIDENCE_DATABASE: data.slopDb,
        EVIDENCE_SOURCE: data.vettingEvidence,
        EVIDENCE_BACKUPS: data.vettingEvidenceBackups,
        EVIDENCE_BACKUP_QUEUE: data.backupQueue,
      },
    }).pipe(Alchemy.AdoptPolicy.adopt(true));

    const backupConsumerConfig = backupConfig.file.queues?.consumers?.[0];
    yield* Cloudflare.Queues.Consumer("VettingBackupConsumer", {
      queueId: data.backupQueue.queueId,
      scriptName: backupWorker.workerName,
      deadLetterQueue: data.backupDlq.queueName,
      settings: queueConsumerSettings(backupConsumerConfig),
    }).pipe(Alchemy.AdoptPolicy.adopt(true));

    const sandboxContainer = sandboxConfig.file.containers?.[0];
    const sandboxClassName =
      sandboxContainer?.class_name ??
      sandboxConfig.file.durable_objects?.bindings?.[0]?.class_name ??
      "OfflineSandbox";
    const sandboxWorker = yield* Cloudflare.Worker("VettingSandbox", {
      name: ctx.isLocal ? `slop-sandbox-${ctx.stageTarget.stage}` : sandboxConfig.file.name,
      main: resolveWorkerScript(sandboxConfig),
      bundle: false,
      workersDev: ctx.isLocal,
      compatibility: workerCompatibility(sandboxConfig),
      observability: workerObservability(sandboxConfig),
      env: {
        ...workerVars(sandboxConfig),
        RUNNER: ctx.isLocal
          ? Cloudflare.DurableObject(sandboxClassName, { storage: "sqlite" })
          : Cloudflare.Container("OfflineSandbox", {
              className: sandboxClassName,
              context: path.resolve(rootDir, "apps/security/sandbox"),
              dockerfile: "Dockerfile",
              maxInstances: sandboxContainer?.max_instances ?? 2,
              instanceType: (sandboxContainer?.instance_type ??
                "basic") as Cloudflare.Containers.ContainerApplication.InstanceType,
            }),
      },
    }).pipe(Alchemy.AdoptPolicy.adopt(true));

    const slopbotQueue = ctx.isProduction
      ? yield* Cloudflare.Queues.Queue("SlopbotJobsQueue", {
          name: slopbotConfig.file.queues?.producers?.[0]?.queue ?? "slopbot-jobs",
        }).pipe(Alchemy.AdoptPolicy.adopt(true), Alchemy.RemovalPolicy.retain())
      : ctx.isLocal
        ? yield* Cloudflare.Queues.Queue("SlopbotJobsQueue", {
            name: `slopbot-jobs-${ctx.stageTarget.stage}`,
          }).pipe(Alchemy.AdoptPolicy.adopt(true))
        : undefined;

    const slopbotDlq = ctx.isProduction
      ? yield* Cloudflare.Queues.Queue("SlopbotJobsDlq", {
          name: slopbotConfig.file.queues?.consumers?.[0]?.dead_letter_queue ?? "slopbot-jobs-dlq",
        }).pipe(Alchemy.AdoptPolicy.adopt(true), Alchemy.RemovalPolicy.retain())
      : ctx.isLocal
        ? yield* Cloudflare.Queues.Queue("SlopbotJobsDlq", {
            name: `slopbot-jobs-dlq-${ctx.stageTarget.stage}`,
          }).pipe(Alchemy.AdoptPolicy.adopt(true))
        : undefined;

    const notifyWorkerName = ctx.isLocal
      ? `slop-notify-${ctx.stageTarget.stage}`
      : notifyConfig.file.name;

    const localMergeVerifierWorker = ctx.isLocal
      ? yield* Cloudflare.Worker("LocalMergeVerifier", {
          name: `slop-merge-verifier-${ctx.stageTarget.stage}`,
          main: path.join(rootDir, "packages/platform/src/testing/emulate/localMergeVerifierWorker.mjs"),
          bundle: false,
          workersDev: true,
          compatibility: workerCompatibility(slopbotConfig),
          env: {
            ...(process.env.SLOPBOT_EMULATE_URL?.trim()
              ? { SLOPBOT_EMULATE_URL: process.env.SLOPBOT_EMULATE_URL.trim() }
              : {}),
          },
        }).pipe(Alchemy.AdoptPolicy.adopt(true))
      : undefined;

    const slopbotWorker = yield* Cloudflare.Worker("Slopbot", {
      name: ctx.isLocal ? `slop-slopbot-${ctx.stageTarget.stage}` : slopbotConfig.file.name,
      main: resolveWorkerScript(slopbotConfig),
      bundle: false,
      workersDev: ctx.isLocal,
      compatibility: workerCompatibility(slopbotConfig),
      observability: workerObservability(slopbotConfig),
      ...(slopbotConfig.file.limits?.cpu_ms !== undefined
        ? { limits: { cpuMs: slopbotConfig.file.limits.cpu_ms } }
        : {}),
      ...(!ctx.isLocal && slopbotConfig.file.triggers?.crons
        ? { crons: [...slopbotConfig.file.triggers.crons] }
        : {}),
      env: {
        ...workerVars(slopbotConfig, ctx.isLocal ? localSlopbotVars() : {}),
        SLOPBOT_DB: data.slopDb,
        VALUE_MERGE_VERIFIER: Cloudflare.WorkerEntrypoint(
          localMergeVerifierWorker ?? sandboxWorker,
          findServiceBinding(slopbotConfig, "VALUE_MERGE_VERIFIER")?.entrypoint ?? "MergeVerifier",
        ),
        ...(slopbotQueue ? { SLOPBOT_QUEUE: slopbotQueue } : {}),
      },
    }).pipe(Alchemy.AdoptPolicy.adopt(true));

    if (slopbotQueue && slopbotDlq) {
      const slopbotConsumerConfig = slopbotConfig.file.queues?.consumers?.[0];
      yield* Cloudflare.Queues.Consumer("SlopbotJobsConsumer", {
        queueId: slopbotQueue.queueId,
        scriptName: slopbotWorker.workerName,
        deadLetterQueue: slopbotDlq.queueName,
        settings: queueConsumerSettings(slopbotConsumerConfig),
      }).pipe(Alchemy.AdoptPolicy.adopt(true));
      const slopbotDlqConsumerConfig = slopbotConfig.file.queues?.consumers?.[1];
      yield* Cloudflare.Queues.Consumer("SlopbotJobsDlqConsumer", {
        queueId: slopbotDlq.queueId,
        scriptName: slopbotWorker.workerName,
        settings: queueConsumerSettings(slopbotDlqConsumerConfig) ?? { batchSize: 1, maxRetries: 0 },
      }).pipe(Alchemy.AdoptPolicy.adopt(true));
    }

    const notifyWorker = yield* Cloudflare.Worker("Notify", {
      name: notifyWorkerName,
      main: resolveWorkerScript(notifyConfig),
      bundle: false,
      workersDev: ctx.isLocal,
      compatibility: workerCompatibility(notifyConfig),
      observability: workerObservability(notifyConfig),
      ...(!ctx.isLocal && notifyConfig.file.triggers?.crons
        ? { crons: [...notifyConfig.file.triggers.crons] }
        : {}),
      env: {
        ...workerVars(notifyConfig, ctx.isLocal ? { SLOP_ENVIRONMENT: "local" } : {}),
        SLOP_DB: data.slopDb,
        SLOPBOT: slopbotWorker,
        ADMIN_EMAIL: data.adminEmail,
      },
    }).pipe(Alchemy.AdoptPolicy.adopt(true));

    if (findServiceBinding(slopbotConfig, "SLOP_NOTIFY")) {
      yield* slopbotWorker.bind("SLOP_NOTIFY", {
        bindings: [{ type: "service", name: "SLOP_NOTIFY", service: notifyWorker.workerName }],
      });
    }

    const startLimiter = identityConfig.file.ratelimits?.find(
      (r) => r.name === "IDENTITY_START_LIMITER",
    );
    const pollLimiter = identityConfig.file.ratelimits?.find(
      (r) => r.name === "IDENTITY_POLL_LIMITER",
    );

    const identityWorker = yield* Cloudflare.Worker("Identity", {
      name: ctx.isLocal ? `slop-identity-${ctx.stageTarget.stage}` : identityConfig.file.name,
      main: resolveWorkerScript(identityConfig),
      bundle: false,
      workersDev: ctx.isLocal,
      ...(!ctx.isLocal ? { domain: IDENTITY_DOMAINS[ctx.tier] } : {}),
      compatibility: workerCompatibility(identityConfig),
      observability: workerObservability(identityConfig),
      ...(!ctx.isLocal && identityConfig.file.triggers?.crons
        ? { crons: [...identityConfig.file.triggers.crons] }
        : {}),
      env: {
        ...workerVars(identityConfig, ctx.isLocal ? localIdentityVars : {}),
        IDENTITY_DB: data.slopDb,
        REPORTING_READINESS: Cloudflare.WorkerEntrypoint(
          slopbotWorker,
          findServiceBinding(identityConfig, "REPORTING_READINESS")?.entrypoint ??
            "ReportingReadinessRefresher",
        ),
        ...(ctx.isLocal || findServiceBinding(identityConfig, "SLOP_NOTIFY")
          ? { SLOP_NOTIFY: notifyWorker }
          : {}),
        IDENTITY_START_LIMITER: Cloudflare.Workers.RateLimit("IDENTITY_START_LIMITER", {
          namespaceId: Number(startLimiter?.namespace_id ?? "81001"),
          simple: {
            limit: startLimiter?.simple.limit ?? 60,
            period: startLimiter?.simple.period ?? 60,
          },
        }),
        IDENTITY_POLL_LIMITER: Cloudflare.Workers.RateLimit("IDENTITY_POLL_LIMITER", {
          namespaceId: Number(pollLimiter?.namespace_id ?? "81002"),
          simple: {
            limit: pollLimiter?.simple.limit ?? 600,
            period: pollLimiter?.simple.period ?? 60,
          },
        }),
      },
    }).pipe(Alchemy.AdoptPolicy.adopt(true));

    return { backupWorker, sandboxWorker, slopbotWorker, notifyWorker, identityWorker, slopbotQueue, slopbotDlq };
  });
}

function provisionScheduledWorkers(
  ctx: StackContext,
  slopDb: Effect.Success<ReturnType<typeof provisionDataResources>>["slopDb"],
  notifyWorker: Effect.Success<ReturnType<typeof provisionCoreWorkers>>["notifyWorker"],
  slopbotWorker: Effect.Success<ReturnType<typeof provisionCoreWorkers>>["slopbotWorker"],
) {
  return Effect.gen(function* () {
    const deployedNames: Array<Alchemy.Input<string>> = [];
    if (ctx.isLocal) return deployedNames;

    const feeConverterConfig = findReviewedConfig(ctx.reviewed, "fees", "feeConverter", ctx.tier);
    const referralConfig = findReviewedConfig(ctx.reviewed, "settlement", "referralAccrual", ctx.tier);
    const paymentsConfig = findReviewedConfig(ctx.reviewed, "settlement", "payments", ctx.tier);

    const attestersByName = new Map<string, Cloudflare.Worker>();
    if (isServiceReleaseEnabled("PaymentAttesters", ctx.tier)) {
      for (const attesterConfig of selectAttesterConfigs(ctx.reviewed, ctx.tier)) {
        const journalClass =
          attesterConfig.file.durable_objects?.bindings?.[0]?.class_name ?? "PaymentSignerJournal";
        const attester = yield* Cloudflare.Worker(attesterLogicalId(attesterConfig), {
          name: attesterConfig.file.name,
          main: resolveWorkerScript(attesterConfig),
          bundle: false,
          workersDev: false,
          compatibility: workerCompatibility(attesterConfig),
          observability: workerObservability(attesterConfig),
          ...(attesterConfig.file.triggers?.crons
            ? { crons: [...attesterConfig.file.triggers.crons] }
            : {}),
          env: {
            ...workerVars(attesterConfig),
            PAYMENTS_DB: slopDb,
            JOURNAL: Cloudflare.DurableObject(journalClass, { storage: "sqlite" }),
          },
        }).pipe(Alchemy.AdoptPolicy.adopt(true));
        attestersByName.set(attesterConfig.file.name, attester);
        deployedNames.push(attester.workerName);
      }
    }

    if (isServiceReleaseEnabled("FeeConverter", ctx.tier)) {
      const feeConverter = yield* Cloudflare.Worker("FeeConverter", {
        name: feeConverterConfig.file.name,
        main: resolveWorkerScript(feeConverterConfig),
        bundle: false,
        workersDev: false,
        compatibility: workerCompatibility(feeConverterConfig),
        observability: workerObservability(feeConverterConfig),
        ...(feeConverterConfig.file.triggers?.crons
          ? { crons: [...feeConverterConfig.file.triggers.crons] }
          : {}),
        env: {
          ...workerVars(feeConverterConfig),
          FEE_DB: slopDb,
          ...(findServiceBinding(feeConverterConfig, "SLOPBOT") ? { SLOPBOT: slopbotWorker } : {}),
          ...(findServiceBinding(feeConverterConfig, "SLOP_NOTIFY")
            ? { SLOP_NOTIFY: notifyWorker }
            : {}),
        },
      }).pipe(Alchemy.AdoptPolicy.adopt(true));
      deployedNames.push(feeConverter.workerName);
    }

    if (ctx.isProduction) {
      const submissionFeeConfig = findReviewedConfig(
        ctx.reviewed,
        "fees",
        "submissionFee",
        "Production",
      );
      const submissionFee = yield* Cloudflare.Worker("SubmissionFee", {
        name: submissionFeeConfig.file.name,
        main: resolveWorkerScript(submissionFeeConfig),
        bundle: false,
        workersDev: false,
        compatibility: workerCompatibility(submissionFeeConfig),
        observability: workerObservability(submissionFeeConfig),
        ...(submissionFeeConfig.file.triggers?.crons
          ? { crons: [...submissionFeeConfig.file.triggers.crons] }
          : {}),
        env: { ...workerVars(submissionFeeConfig), SUBMISSION_FEE_DB: slopDb },
      }).pipe(Alchemy.AdoptPolicy.adopt(true));
      deployedNames.push(submissionFee.workerName);
    }

    if (isServiceReleaseEnabled("CardService", ctx.tier)) {
      const cardsConfig = findReviewedConfig(ctx.reviewed, "cards", "cards", "Production");
      const cards = yield* Cloudflare.Worker("CardService", {
        name: cardsConfig.file.name,
        main: resolveWorkerScript(cardsConfig),
        bundle: false,
        workersDev: false,
        compatibility: workerCompatibility(cardsConfig),
        observability: workerObservability(cardsConfig),
        ...(cardsConfig.file.triggers?.crons
          ? { crons: [...cardsConfig.file.triggers.crons] }
          : {}),
        env: { ...workerVars(cardsConfig), SLOP_DB: slopDb, SLOP_NOTIFY: notifyWorker },
      }).pipe(Alchemy.AdoptPolicy.adopt(true));
      deployedNames.push(cards.workerName);
    }

    const referralAccrual = yield* Cloudflare.Worker("ReferralAccrual", {
      name: referralConfig.file.name,
      main: resolveWorkerScript(referralConfig),
      bundle: false,
      workersDev: false,
      compatibility: workerCompatibility(referralConfig),
      observability: workerObservability(referralConfig),
      ...(referralConfig.file.triggers?.crons ? { crons: [...referralConfig.file.triggers.crons] } : {}),
      env: { ...workerVars(referralConfig), REFERRAL_DB: slopDb },
    }).pipe(Alchemy.AdoptPolicy.adopt(true));
    deployedNames.push(referralAccrual.workerName);

    const evmExecutorService = findServiceBinding(paymentsConfig, "EVM_PAYMENT_EXECUTOR")?.service;
    const solanaExecutorService = findServiceBinding(
      paymentsConfig,
      "SOLANA_PAYMENT_EXECUTOR",
    )?.service;
    const evmExecutor = evmExecutorService ? attestersByName.get(evmExecutorService) : undefined;
    const solanaExecutor = solanaExecutorService
      ? attestersByName.get(solanaExecutorService)
      : undefined;

    const paymentsDispatcher = yield* Cloudflare.Worker("PaymentsDispatcher", {
      name: paymentsConfig.file.name,
      main: resolveWorkerScript(paymentsConfig),
      bundle: false,
      workersDev: false,
      compatibility: workerCompatibility(paymentsConfig),
      observability: workerObservability(paymentsConfig),
      ...(paymentsConfig.file.triggers?.crons ? { crons: [...paymentsConfig.file.triggers.crons] } : {}),
      env: {
        ...workerVars(paymentsConfig),
        PAYMENTS_DB: slopDb,
        ...(evmExecutor ? { EVM_PAYMENT_EXECUTOR: evmExecutor } : {}),
        ...(solanaExecutor ? { SOLANA_PAYMENT_EXECUTOR: solanaExecutor } : {}),
      },
    }).pipe(Alchemy.AdoptPolicy.adopt(true));
    deployedNames.push(paymentsDispatcher.workerName);

    return deployedNames;
  });
}

export default Alchemy.Stack(
  "SlopDotCash",
  {
    providers: Cloudflare.providers(),
    state: resolveSlopStateLayer(rootDir),
  },
  Effect.gen(function* () {
    const stageName = yield* Alchemy.Stage;
    const stageTarget = resolveStage({ stage: stageName, cwd: rootDir });
    if (stageTarget.kind === "preview") {
      throw new Error(
        `Unsupported preview stage "${stageTarget.stage}": preview stages must not adopt or mutate reviewed staging or production resources`,
      );
    }
    const reviewed = loadReviewedConfigs(rootDir);
    const isProduction = stageTarget.kind === "production";
    const isLocal = stageTarget.kind === "dev" || stageTarget.kind === "test";
    const tier: SlopEnvironment = isProduction ? "Production" : "Staging";
    const envName: "production" | "staging" = isProduction ? "production" : "staging";
    const ctx: StackContext = { stageTarget, reviewed, isProduction, isLocal, tier, envName };

    assertSlopStageIsolation(stageTarget, reviewed);
    const migrationLedger = verifyPinnedMigrationLedger(rootDir);

    const data = yield* provisionDataResources(ctx);
    const core = yield* provisionCoreWorkers(ctx, data);
    const scheduledWorkerNames = yield* provisionScheduledWorkers(ctx, data.slopDb, core.notifyWorker, core.slopbotWorker);

    const pagesConfig = findReviewedConfig(reviewed, "app", "pages", tier);
    const bundleDir = process.env.SLOP_RELEASE_BUNDLE?.trim() ?? "";
    const receiptsDir = process.env.SLOP_RELEASE_RECEIPTS?.trim() ?? "";
    const siteAssetsDir = bundleDir ? path.join(bundleDir, "site") : appDistDir;
    const assets = fs.existsSync(path.join(siteAssetsDir, "index.html"))
      ? hashAssetDirectory(siteAssetsDir)
      : { directory: siteAssetsDir, path: siteAssetsDir, hash: "unbuilt", fileCount: 0, totalBytes: 0 };

    if (isLocal) {
      const runWorkerFirst = loadPagesRoutes(rootDir);
      const localSite = yield* Cloudflare.Worker("Site", {
        name: `slop-site-${stageTarget.stage}`,
        main: path.join(appDistDir, "_worker.js"),
        bundle: false,
        workersDev: true,
        compatibility: workerCompatibility(pagesConfig),
        assets: {
          directory: assets.directory,
          hash: assets.hash,
          notFoundHandling: "single-page-application",
          runWorkerFirst: [...runWorkerFirst],
        },
        env: {
          ...workerVars(pagesConfig, { SLOP_ENVIRONMENT: "local" }),
          SLOP_DB: data.slopDb,
          PUBLIC_DATA: data.publicData,
          PRIVATE_TRACES: data.privateTraces,
          BLOG_MEDIA: data.blogMedia,
          SECURITY_REPORTS: data.securityReports,
          VETTING_EVIDENCE: data.vettingEvidence,
          SLOP_IDENTITY: core.identityWorker,
          SLOPBOT: core.slopbotWorker,
          SLOPBOT_VALUE_IMPORT: Cloudflare.WorkerEntrypoint(
            core.slopbotWorker,
            findServiceBinding(pagesConfig, "SLOPBOT_VALUE_IMPORT")?.entrypoint ??
              "HistoricalValuePublisher",
          ),
          VETTING_SANDBOX: core.sandboxWorker,
          SLOP_NOTIFY: core.notifyWorker,
        },
      }).pipe(Alchemy.AdoptPolicy.adopt(true));

      const verification = yield* VerifySlopDeployment({
        url: localSite.url,
        identityUrl: core.identityWorker.url,
        identityWorkerName: core.identityWorker.workerName,
        publicationRef: localSite.workerName,
        assetHash: assets.hash,
        commitSha: undefined,
        localMode: true,
      });

      return {
        stage: stageTarget.stage,
        environment: envName,
        url: localSite.url,
        identityUrl: core.identityWorker.url,
        slopbotUrl: core.slopbotWorker.url,
        workers: {
          backup: core.backupWorker.workerName,
          sandbox: core.sandboxWorker.workerName,
          slopbot: core.slopbotWorker.workerName,
          notify: core.notifyWorker.workerName,
          identity: core.identityWorker.workerName,
        },
        buckets: {
          publicData: data.publicData.bucketName,
          privateTraces: data.privateTraces.bucketName,
          blogMedia: data.blogMedia.bucketName,
          securityReports: data.securityReports.bucketName,
          vettingEvidence: data.vettingEvidence.bucketName,
          vettingEvidenceBackups: data.vettingEvidenceBackups.bucketName,
        },
        queues: {
          backup: data.backupQueue.queueName,
          backupDlq: data.backupDlq.queueName,
          ...(core.slopbotQueue ? { slopbot: core.slopbotQueue.queueName } : {}),
          ...(core.slopbotDlq ? { slopbotDlq: core.slopbotDlq.queueName } : {}),
        },
        migrations: migrationLedger.count,
        assetHash: assets.hash,
        verification,
      };
    }

    const executePagesPublish = process.env.SLOP_ALCHEMY_PAGES_PUBLISH === "1";
    const expectedManifestSha256 = process.env.SLOP_RELEASE_MANIFEST_SHA256?.trim();
    if (executePagesPublish && (!bundleDir || !expectedManifestSha256)) {
      throw new Error(
        "SLOP_ALCHEMY_PAGES_PUBLISH=1 requires SLOP_RELEASE_BUNDLE and SLOP_RELEASE_MANIFEST_SHA256",
      );
    }
    const manifest = bundleDir
      ? verifyReleaseManifest(bundleDir, expectedManifestSha256, envName)
      : undefined;

    const pagesProject = yield* Cloudflare.Pages.Project("SlopPages", {
      name: pagesConfig.file.name,
      productionBranch: isProduction ? "main" : "develop",
    }).pipe(Alchemy.AdoptPolicy.adopt(true), Alchemy.RemovalPolicy.retain());

    const pagesPublication = yield* PublishPagesRelease({
      stage: stageTarget.stage,
      environment: envName,
      projectName: pagesProject.name,
      workerNames: [
        core.backupWorker.workerName,
        core.sandboxWorker.workerName,
        core.slopbotWorker.workerName,
        core.notifyWorker.workerName,
        core.identityWorker.workerName,
        ...scheduledWorkerNames,
      ],
      assetHash: assets.hash,
      manifestSha256: manifest?.sha256 ?? assets.hash,
      bundleDir,
      receiptsDir,
      execute: executePagesPublish,
    });

    const siteUrl = SITE_ORIGINS[tier];
    const verification = yield* VerifySlopDeployment({
      url: siteUrl,
      identityUrl: `https://${IDENTITY_DOMAINS[tier]}`,
      identityWorkerName: core.identityWorker.workerName,
      publicationRef: pagesPublication.mode,
      assetHash: assets.hash,
      commitSha: manifest?.sourceSha,
      localMode: false,
    });

    return {
      stage: stageTarget.stage,
      environment: envName,
      url: siteUrl,
      identityUrl: `https://${IDENTITY_DOMAINS[tier]}`,
      pagesProject: pagesProject.name,
      pagesPublication,
      migrations: migrationLedger.count,
      assetHash: assets.hash,
      verification,
    };
  }),
);
