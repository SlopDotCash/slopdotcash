import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { assertStageGuard, type StageTarget } from "vibestack/alchemy";

export type SlopEnvironment = "Production" | "Staging";

export type SlopService =
  | "PaymentAttesters"
  | "FeeConverter"
  | "VettingSandbox"
  | "Notify"
  | "Slopbot"
  | "RepositoryAccess"
  | "IdentityWorker"
  | "VettingBackup"
  | "VettingRetention"
  | "Referral"
  | "SubmissionFee"
  | "CardService";

export const PUBLICATION_ORDER: readonly SlopService[] = [
  "PaymentAttesters",
  "FeeConverter",
  "VettingSandbox",
  "Notify",
  "Slopbot",
  "RepositoryAccess",
  "IdentityWorker",
  "VettingBackup",
  "VettingRetention",
  "Referral",
  "SubmissionFee",
  "CardService",
];

export const SITE_ORIGINS: Readonly<Record<SlopEnvironment, string>> = {
  Production: "https://slop.cash",
  Staging: "https://staging.slop.cash",
};

export const IDENTITY_DOMAINS: Readonly<Record<SlopEnvironment, string>> = {
  Production: "identity.slop.cash",
  Staging: "identity-staging.slop.cash",
};

export const PRODUCTION_DOMAINS: readonly string[] = [
  "slop.cash",
  "api.slop.cash",
  "identity.slop.cash",
];

export const PINNED_MIGRATION_COUNT = 164;
export const PINNED_MIGRATION_LEDGER_SHA256 =
  "41bc60076356a4b31cf6bed63514f0d3273940e7a3306a272837adc9f923a87f";

const MAINNET_MARKERS = [
  "base-mainnet",
  "ethereum-mainnet",
  "robinhood-mainnet",
  "solana-mainnet",
  "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
] as const;

const MAINNET_NETWORKS = new Set(["base-mainnet", "ethereum", "robinhood-mainnet", "solana-mainnet"]);
const MAINNET_CHAIN_IDS = new Set(["1", "8453", "4663"]);
const APPENDED_MIGRATION_PATTERN = /^(?:0[2-9][0-9]{2}|[1-9][0-9]{3})_[a-z0-9_]+\.sql$/u;
const MAX_CONFIG_BYTES = 256 * 1024;
const MAX_MIGRATION_BYTES = 4 * 1024 * 1024;

export interface ReviewedD1Binding {
  readonly binding: string;
  readonly database_name: string;
  readonly database_id: string;
  readonly migrations_dir?: string;
}

export interface ReviewedBucketBinding {
  readonly binding: string;
  readonly bucket_name: string;
}

export interface ReviewedQueueProducer {
  readonly binding: string;
  readonly queue: string;
}

export interface ReviewedQueueConsumer {
  readonly queue: string;
  readonly max_batch_size?: number;
  readonly max_batch_timeout?: number;
  readonly max_retries?: number;
  readonly retry_delay?: number;
  readonly max_concurrency?: number;
  readonly dead_letter_queue?: string;
}

export interface ReviewedServiceBinding {
  readonly binding: string;
  readonly service: string;
  readonly entrypoint?: string;
  readonly environment?: string;
}

export interface ReviewedRateLimit {
  readonly name: string;
  readonly namespace_id: string;
  readonly simple: {
    readonly limit: number;
    readonly period: 10 | 60;
  };
}

export interface ReviewedEmailBinding {
  readonly name: string;
  readonly destination_address?: string;
  readonly allowed_destination_addresses?: readonly string[];
}

export interface ReviewedRoute {
  readonly pattern: string;
  readonly custom_domain?: boolean;
}

export interface ReviewedContainer {
  readonly class_name: string;
  readonly image: string;
  readonly max_instances?: number;
  readonly instance_type?: string;
}

export interface ReviewedWorkerFile {
  readonly name: string;
  readonly main?: string;
  readonly no_bundle?: boolean;
  readonly compatibility_date?: string;
  readonly compatibility_flags?: readonly string[];
  readonly pages_build_output_dir?: string;
  readonly workers_dev?: boolean;
  readonly preview_urls?: boolean;
  readonly limits?: { readonly cpu_ms?: number };
  readonly routes?: readonly ReviewedRoute[];
  readonly triggers?: { readonly crons?: readonly string[] };
  readonly d1_databases?: readonly ReviewedD1Binding[];
  readonly r2_buckets?: readonly ReviewedBucketBinding[];
  readonly queues?: {
    readonly producers?: readonly ReviewedQueueProducer[];
    readonly consumers?: readonly ReviewedQueueConsumer[];
  };
  readonly services?: readonly ReviewedServiceBinding[];
  readonly durable_objects?: {
    readonly bindings?: readonly {
      readonly name: string;
      readonly class_name: string;
      readonly script_name?: string;
    }[];
  };
  readonly containers?: readonly ReviewedContainer[];
  readonly ratelimits?: readonly ReviewedRateLimit[];
  readonly send_email?: readonly ReviewedEmailBinding[];
  readonly vars?: Readonly<Record<string, string>>;
  readonly expectedSecrets?: readonly string[];
  readonly optionalSecrets?: readonly string[];
  readonly observability?: {
    readonly enabled?: boolean;
    readonly logs?: { readonly invocation_logs?: boolean };
  };
}

export interface ReviewedConfig {
  readonly path: string;
  readonly app: string;
  readonly worker: string;
  readonly template: boolean;
  readonly environment: SlopEnvironment | undefined;
  readonly file: ReviewedWorkerFile;
}

export interface MigrationLedgerResult {
  readonly count: number;
  readonly pinnedCount: number;
  readonly appended: readonly string[];
  readonly pinnedSha256: string;
}

export interface ReleaseManifestVerification {
  readonly manifestPath: string;
  readonly sha256: string;
  readonly environment?: string;
  readonly sourceSha?: string;
}

function byteOrder(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function parseJsonText(text: string): unknown {
  return JSON.parse(text.replace(/^\uFEFF/u, "")) as unknown;
}

function stripJsonComments(text: string): string {
  let out = "";
  let index = 0;
  let quoted = false;
  while (index < text.length) {
    const ch = text[index] ?? "";
    const next = text[index + 1] ?? "";
    if (quoted) {
      out += ch === "\\" ? ch + next : ch;
      if (ch === "\"") quoted = false;
      index += ch === "\\" ? 2 : 1;
      continue;
    }
    if (ch === "/" && next === "/") {
      const end = text.indexOf("\n", index);
      index = end === -1 ? text.length : end;
      continue;
    }
    if (ch === "/" && next === "*") {
      const end = text.indexOf("*/", index + 2);
      index = end === -1 ? text.length : end + 2;
      out += " ";
      continue;
    }
    if (ch === ",") {
      let look = index + 1;
      while (look < text.length) {
        const ahead = text[look] ?? "";
        if (/\s/u.test(ahead)) look += 1;
        else if (ahead === "/" && text[look + 1] === "/") {
          const end = text.indexOf("\n", look);
          look = end === -1 ? text.length : end;
        } else if (ahead === "/" && text[look + 1] === "*") {
          const end = text.indexOf("*/", look + 2);
          look = end === -1 ? text.length : end + 2;
        } else break;
      }
      if (text[look] === "}" || text[look] === "]") {
        index += 1;
        continue;
      }
    }
    if (ch === "\"") quoted = true;
    out += ch;
    index += 1;
  }
  return out;
}

function sha256Hex(value: Uint8Array | string): string {
  return createHash("sha256").update(value).digest("hex");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseTier(value: string | undefined): SlopEnvironment | undefined {
  if (value === "production") return "Production";
  if (value === "staging") return "Staging";
  return undefined;
}

export function isPagesConfig(entry: ReviewedConfig): boolean {
  return entry.file.pages_build_output_dir !== undefined;
}

export function loadReviewedConfigs(rootDir: string): readonly ReviewedConfig[] {
  const appsDir = path.join(rootDir, "apps");
  const appNames = fs.readdirSync(appsDir).sort(byteOrder);
  const configs: ReviewedConfig[] = [];

  for (const app of appNames) {
    const wranglerDir = path.join(appsDir, app, "wrangler");
    if (!fs.existsSync(wranglerDir) || !fs.statSync(wranglerDir).isDirectory()) continue;
    for (const fileName of fs.readdirSync(wranglerDir).sort(byteOrder)) {
      if (!fileName.endsWith(".jsonc")) continue;
      const relPath = `apps/${app}/wrangler/${fileName}`;
      const absPath = path.join(rootDir, relPath);
      const bytes = fs.readFileSync(absPath);
      if (bytes.byteLength > MAX_CONFIG_BYTES) {
        throw new Error(`${relPath} exceeds maximum config size (${String(MAX_CONFIG_BYTES)} bytes)`);
      }
      const parsed: unknown = parseJsonText(stripJsonComments(bytes.toString("utf8")));
      if (!isRecord(parsed) || typeof parsed.name !== "string" || parsed.name.length === 0) {
        throw new Error(`${relPath} is missing a valid worker name`);
      }
      const file = parsed as unknown as ReviewedWorkerFile;
      const parts = fileName.slice(0, -".jsonc".length).split(".");
      const worker = parts[0] ?? "";
      const suffix = parts.length > 1 ? (parts.at(-1) ?? "") : "";
      const named = parseTier(suffix);
      const declared = file.vars?.SLOP_ENVIRONMENT;
      const stated = parseTier(declared);
      if (declared !== undefined && stated === undefined) {
        throw new Error(`${relPath} declares unknown SLOP_ENVIRONMENT "${declared}"`);
      }
      if (named !== undefined && stated !== undefined && named !== stated) {
        throw new Error(`${relPath} is named for ${suffix} but declares SLOP_ENVIRONMENT "${declared ?? ""}"`);
      }
      configs.push({
        path: relPath,
        app,
        worker,
        template: suffix === "template",
        environment: named ?? stated,
        file,
      });
    }
  }

  if (configs.length === 0) {
    throw new Error("No reviewed Worker configurations found under apps/*/wrangler");
  }
  return configs;
}

function routeKey(pattern: string): string {
  const bare = pattern.trim().toLowerCase().replace(/^https?:\/\//u, "").replace(/\/\*$/u, "").replace(/\/$/u, "");
  const slash = bare.indexOf("/");
  const host = (slash === -1 ? bare : bare.slice(0, slash)).replace(/\.$/u, "");
  return slash === -1 ? host : `${host}${bare.slice(slash)}`;
}

interface RouteParts {
  readonly host: string;
  readonly path: string;
}

function routeParts(pattern: string): RouteParts {
  const bare = pattern.trim().toLowerCase().replace(/^https?:\/\//u, "");
  const slash = bare.indexOf("/");
  const host = (slash === -1 ? bare : bare.slice(0, slash)).replace(/\.$/u, "");
  return { host, path: slash === -1 ? "/*" : bare.slice(slash) };
}

function hostMatches(host: string, pattern: string): boolean {
  if (pattern === "*") return true;
  if (pattern.startsWith("*.")) {
    const suffix = pattern.slice(2);
    return host !== suffix && host.endsWith(`.${suffix}`);
  }
  if (pattern.startsWith("*")) {
    const suffix = pattern.slice(1);
    return host === suffix || host.endsWith(`.${suffix}`);
  }
  return host === pattern;
}

function hostsOverlap(a: string, b: string): boolean {
  if (a === "*" || b === "*") return true;
  if (!a.includes("*") && !b.includes("*")) return a === b;
  if (!a.includes("*")) return hostMatches(a, b);
  if (!b.includes("*")) return hostMatches(b, a);
  const suffixA = a.replace(/^\*\.?/u, "");
  const suffixB = b.replace(/^\*\.?/u, "");
  return suffixA === suffixB || suffixA.endsWith(`.${suffixB}`) || suffixB.endsWith(`.${suffixA}`);
}

function pathsOverlap(a: string, b: string): boolean {
  const prefix = (path: string) => (path.endsWith("/*") ? path.slice(0, -1) : undefined);
  const prefixA = prefix(a);
  const prefixB = prefix(b);
  if (prefixA !== undefined && prefixB !== undefined) {
    return prefixA.startsWith(prefixB) || prefixB.startsWith(prefixA);
  }
  if (prefixA !== undefined) return b.startsWith(prefixA) || `${b}/` === prefixA;
  if (prefixB !== undefined) return a.startsWith(prefixB) || `${a}/` === prefixB;
  return a === b;
}

function routesOverlap(a: string, b: string): boolean {
  const partsA = routeParts(a);
  const partsB = routeParts(b);
  return hostsOverlap(partsA.host, partsB.host) && pathsOverlap(partsA.path, partsB.path);
}

function resourceKeys(file: ReviewedWorkerFile): readonly string[] {
  return [
    `worker:${file.name}`,
    ...(file.d1_databases ?? []).flatMap((db) => [`d1:${db.database_id}`, `d1:${db.database_name}`]),
    ...(file.r2_buckets ?? []).map((bucket) => `r2:${bucket.bucket_name}`),
    ...(file.queues?.producers ?? []).map((producer) => `queue:${producer.queue}`),
    ...(file.queues?.consumers ?? []).flatMap((consumer) => [
      `queue:${consumer.queue}`,
      ...(consumer.dead_letter_queue ? [`queue:${consumer.dead_letter_queue}`] : []),
    ]),
    ...(file.services ?? []).map((service) => `worker:${service.service}`),
    ...(file.durable_objects?.bindings ?? []).flatMap((binding) =>
      binding.script_name ? [`worker:${binding.script_name}`] : [],
    ),
    ...(file.routes ?? []).map((route) => `route:${routeKey(route.pattern)}`),
    ...(file.ratelimits ?? []).map((limit) => `ratelimit:${limit.namespace_id}`),
  ];
}

function stagingViolation(entry: ReviewedConfig): string | undefined {
  const vars = entry.file.vars ?? {};
  const isConverter = entry.app === "fees" || vars.FEE_CONVERTER_MODE !== undefined;
  if (isConverter && vars.FEE_CONVERTER_MODE !== "dry_run") {
    return `${entry.path} runs staging fee converter outside dry_run`;
  }
  if ((isConverter || vars.BUYBACK_MODE !== undefined) && vars.BUYBACK_MODE !== "off") {
    return `${entry.path} enables buyback in staging`;
  }
  if (vars.SIGNER_STACK !== undefined && vars.SIGNER_STACK !== "test") {
    return `${entry.path} runs staging signer stack "${vars.SIGNER_STACK}"`;
  }
  const normalize = (text: string) => text.toLowerCase().replaceAll("_", "-");
  const texts = [entry.file.name, ...Object.keys(vars), ...Object.values(vars)].map(normalize);
  const mainnetMarker = MAINNET_MARKERS.find((marker) =>
    texts.some((text) => text.includes(normalize(marker))),
  );
  if (mainnetMarker) return `${entry.path} references mainnet marker "${mainnetMarker}"`;
  const mainnetNetwork = [vars.PAYMENT_NETWORK, vars.PAYMENT_NETWORKS]
    .filter((value): value is string => value !== undefined)
    .flatMap((value) => normalize(value).split(/[^a-z0-9-]+/u))
    .find((token) => MAINNET_NETWORKS.has(token));
  if (mainnetNetwork) return `${entry.path} references mainnet marker "${mainnetNetwork}"`;
  const mainnetChain = Object.entries(vars).find(
    ([key, value]) => key.endsWith("_CHAIN_ID") && MAINNET_CHAIN_IDS.has(String(Number(value.trim()))),
  );
  return mainnetChain ? `${entry.path} references mainnet chain ${mainnetChain[1]}` : undefined;
}

export function findConfigIsolationIssue(reviewed: readonly ReviewedConfig[]): string | undefined {
  const deployable = reviewed.filter((entry) => !entry.template);
  const homeless = deployable.find((entry) => entry.environment === undefined);
  if (homeless) return `${homeless.path} declares no environment`;

  const productionOwners = new Map<string, ReviewedConfig>();
  for (const entry of deployable.filter((item) => item.environment === "Production")) {
    for (const key of resourceKeys(entry.file)) productionOwners.set(key, entry);
  }
  const productionRoutes = deployable
    .filter((item) => item.environment === "Production")
    .flatMap((owner) => (owner.file.routes ?? []).map((route) => ({ owner, pattern: route.pattern })));
  for (const entry of deployable.filter((item) => item.environment === "Staging")) {
    for (const route of entry.file.routes ?? []) {
      const shared = productionRoutes.find((production) => routesOverlap(route.pattern, production.pattern));
      if (shared) {
        return `${entry.path} and ${shared.owner.path} share route:${routeKey(shared.pattern)} via overlapping staging route ${route.pattern}: staging and production must never share a resource`;
      }
    }
    for (const key of resourceKeys(entry.file)) {
      const owner = productionOwners.get(key);
      if (owner) {
        return `${entry.path} and ${owner.path} share ${key}: staging and production must never share a resource`;
      }
    }
    const issue = stagingViolation(entry);
    if (issue) return issue;
  }

  for (const environment of ["Production", "Staging"] as const) {
    const inEnv = deployable.filter((entry) => entry.environment === environment);
    const dbIds = new Set(
      inEnv.flatMap((entry) => (entry.file.d1_databases ?? []).map((db) => db.database_id)),
    );
    if (dbIds.size > 1) return `${environment} configs bind more than one D1 database`;

    const traceBuckets = new Set<string>();
    const reportBuckets = new Set<string>();
    for (const entry of inEnv) {
      const buckets = entry.file.r2_buckets ?? [];
      const trace = buckets.find((bucket) => bucket.binding === "PRIVATE_TRACES");
      const reports = buckets.find((bucket) => bucket.binding === "SECURITY_REPORTS");
      if (trace) traceBuckets.add(trace.bucket_name);
      if (reports) reportBuckets.add(reports.bucket_name);
      if (trace && reports && trace.bucket_name === reports.bucket_name) {
        return `${entry.path} binds PRIVATE_TRACES and SECURITY_REPORTS to the same bucket ${trace.bucket_name}`;
      }
      if (isPagesConfig(entry) && (trace !== undefined) !== (reports !== undefined)) {
        return `${entry.path} must bind PRIVATE_TRACES and SECURITY_REPORTS to separate R2 buckets`;
      }
    }
    for (const bucketName of traceBuckets) {
      if (reportBuckets.has(bucketName)) {
        return `${environment} configs share bucket ${bucketName} between PRIVATE_TRACES and SECURITY_REPORTS`;
      }
    }
  }

  const exposed = deployable.find(
    (entry) => !isPagesConfig(entry) && (entry.file.workers_dev !== false || entry.file.preview_urls !== false),
  );
  return exposed ? `${exposed.path} must disable workers_dev and preview_urls` : undefined;
}

export function selectTierConfigs(
  reviewed: readonly ReviewedConfig[],
  tier: SlopEnvironment,
): readonly ReviewedConfig[] {
  return reviewed.filter((entry) => !entry.template && entry.environment === tier);
}

export function findReviewedConfig(
  reviewed: readonly ReviewedConfig[],
  app: string,
  worker: string,
  tier: SlopEnvironment,
): ReviewedConfig {
  const matches = reviewed.filter(
    (entry) => !entry.template && entry.app === app && entry.worker === worker && entry.environment === tier,
  );
  const [match] = matches;
  if (!match || matches.length !== 1) {
    throw new Error(`Expected exactly one reviewed ${tier} config for apps/${app}/wrangler/${worker}.*.jsonc`);
  }
  return match;
}

export function selectAttesterConfigs(
  reviewed: readonly ReviewedConfig[],
  tier: SlopEnvironment,
): readonly ReviewedConfig[] {
  const matches = reviewed.filter(
    (entry) => !entry.template && entry.app === "settlement" && entry.worker === "attester" && entry.environment === tier,
  );
  if (matches.length === 0) {
    throw new Error(`Expected reviewed ${tier} attester configs under apps/settlement/wrangler/attester.*.jsonc`);
  }
  return matches;
}

export function attesterLogicalId(config: ReviewedConfig): string {
  const network = config.file.vars?.PAYMENT_NETWORK?.trim() || config.file.name;
  const suffix = network
    .split(/[^a-zA-Z0-9]+/u)
    .filter((part) => part.length > 0)
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join("");
  return `PaymentAttester${suffix}`;
}

export function findServiceBinding(
  config: ReviewedConfig,
  binding: string,
): ReviewedServiceBinding | undefined {
  return config.file.services?.find((service) => service.binding === binding);
}

export function assertSlopStageIsolation(
  stageTarget: StageTarget,
  reviewed: readonly ReviewedConfig[],
  options: {
    readonly allowProduction?: boolean;
    readonly resourceIds?: Readonly<Record<string, string | undefined>>;
    readonly domains?: readonly string[];
  } = {},
): void {
  if (stageTarget.kind === "preview") {
    throw new Error(
      `Unsupported preview stage "${stageTarget.stage}": preview stages must not adopt or mutate reviewed staging or production resources`,
    );
  }
  const isolationIssue = findConfigIsolationIssue(reviewed);
  if (isolationIssue) {
    throw new Error(`Reviewed config isolation check failed: ${isolationIssue}`);
  }

  const prodConfigs = selectTierConfigs(reviewed, "Production");
  const productionIds = [
    ...new Set(
      prodConfigs.flatMap((entry) => [
        entry.file.name,
        ...(entry.file.d1_databases ?? []).flatMap((db) => [db.database_id, db.database_name]),
        ...(entry.file.r2_buckets ?? []).map((bucket) => bucket.bucket_name),
        ...(entry.file.queues?.producers ?? []).map((q) => q.queue),
        ...(entry.file.queues?.consumers ?? []).flatMap((q) => [
          q.queue,
          ...(q.dead_letter_queue ? [q.dead_letter_queue] : []),
        ]),
      ]),
    ),
  ];

  const productionDomains = [
    ...new Set([
      ...PRODUCTION_DOMAINS,
      ...prodConfigs.flatMap((entry) => (entry.file.routes ?? []).map((route) => route.pattern)),
    ]),
  ];

  const targetTier: SlopEnvironment = stageTarget.kind === "production" ? "Production" : "Staging";
  const targetConfigs = selectTierConfigs(reviewed, targetTier);

  const defaultResourceIds: Record<string, string | undefined> =
    stageTarget.kind === "dev" || stageTarget.kind === "test"
      ? {}
      : Object.fromEntries(
          targetConfigs.flatMap((entry) => [
            [`worker.${entry.file.name}`, entry.file.name],
            ...(entry.file.d1_databases ?? []).map((db) => [`${entry.file.name}.${db.binding}`, db.database_id]),
            ...(entry.file.r2_buckets ?? []).map((bucket) => [`${entry.file.name}.${bucket.binding}`, bucket.bucket_name]),
            ...(entry.file.queues?.producers ?? []).map((q) => [`${entry.file.name}.${q.binding}`, q.queue]),
            ...(entry.file.queues?.consumers ?? []).flatMap((q, i) => [
              [`${entry.file.name}.consumer[${String(i)}]`, q.queue],
              ...(q.dead_letter_queue
                ? [[`${entry.file.name}.dlq[${String(i)}]`, q.dead_letter_queue] as const]
                : []),
            ]),
          ]),
        );

  const defaultDomains =
    stageTarget.kind === "dev" || stageTarget.kind === "test"
      ? []
      : [
          SITE_ORIGINS[targetTier],
          ...targetConfigs.flatMap((entry) => (entry.file.routes ?? []).map((route) => route.pattern)),
        ];

  assertStageGuard(stageTarget, {
    resourceIds: options.resourceIds ?? defaultResourceIds,
    domains: options.domains ?? defaultDomains,
    productionIds,
    productionDomains,
    allowProduction: options.allowProduction,
  });
}

export function verifyPinnedMigrationLedger(rootDir: string): MigrationLedgerResult {
  const migrationsDir = path.join(rootDir, "migrations");
  const names = fs.readdirSync(migrationsDir).sort(byteOrder);
  if (names.length < PINNED_MIGRATION_COUNT) {
    throw new Error(
      `Migration ledger has ${String(names.length)} files; expected at least ${String(PINNED_MIGRATION_COUNT)}`,
    );
  }
  const lines: string[] = [];
  const appended: string[] = [];
  const monotonicPrefixAfter = 222;
  const seenAppendedPrefixes = new Set<number>();
  for (const [index, name] of names.entries()) {
    const filePath = path.join(migrationsDir, name);
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size > MAX_MIGRATION_BYTES) {
      throw new Error(`migrations/${name} is not a bounded regular file`);
    }
    if (index >= PINNED_MIGRATION_COUNT) {
      if (!APPENDED_MIGRATION_PATTERN.test(name)) {
        throw new Error(`migrations/${name} is not a valid 0200_* appended migration`);
      }
      const prefix = Number.parseInt(name.slice(0, 4), 10);
      if (prefix > monotonicPrefixAfter && seenAppendedPrefixes.has(prefix)) {
        throw new Error(`migrations/${name} reuses appended migration prefix ${String(prefix)}`);
      }
      seenAppendedPrefixes.add(prefix);
      appended.push(name);
      continue;
    }
    const digest = sha256Hex(fs.readFileSync(filePath));
    lines.push(`${name}\t${digest}`);
  }
  const pinnedSha256 = sha256Hex(`${lines.join("\n")}\n`);
  if (pinnedSha256 !== PINNED_MIGRATION_LEDGER_SHA256) {
    throw new Error(
      `Pinned migration ledger SHA-256 mismatch: expected ${PINNED_MIGRATION_LEDGER_SHA256}, got ${pinnedSha256}`,
    );
  }
  return {
    count: names.length,
    pinnedCount: PINNED_MIGRATION_COUNT,
    appended,
    pinnedSha256,
  };
}

export function loadPagesRoutes(rootDir: string): readonly string[] {
  const routesPath = path.join(rootDir, "apps/app/public/_routes.json");
  const parsed: unknown = parseJsonText(fs.readFileSync(routesPath, "utf8"));
  if (!isRecord(parsed) || !Array.isArray(parsed.include)) {
    throw new Error("apps/app/public/_routes.json must define an include array");
  }
  const include = parsed.include.filter((entry): entry is string => typeof entry === "string" && entry.length > 0);
  if (include.length === 0) {
    throw new Error("apps/app/public/_routes.json include array is empty");
  }
  return include;
}

export function verifyReleaseManifest(
  bundleDir: string,
  expectedSha256?: string,
  expectedEnvironment?: "production" | "staging",
): ReleaseManifestVerification {
  const manifestPath = path.join(path.resolve(bundleDir), "release-manifest.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Release manifest not found at ${manifestPath}`);
  }
  const raw = fs.readFileSync(manifestPath);
  const sha256 = sha256Hex(raw);
  if (expectedSha256 && expectedSha256.trim().toLowerCase() !== sha256) {
    throw new Error(`Release manifest SHA-256 mismatch: expected ${expectedSha256}, got ${sha256}`);
  }
  const parsed: unknown = parseJsonText(raw.toString("utf8"));
  const environment = isRecord(parsed) && typeof parsed.environment === "string" ? parsed.environment : undefined;
  const sourceSha = isRecord(parsed) && typeof parsed.sourceSha === "string" ? parsed.sourceSha : undefined;
  if (
    expectedEnvironment &&
    environment?.trim().toLowerCase() !== expectedEnvironment.toLowerCase()
  ) {
    throw new Error(
      `Release manifest environment mismatch: expected "${expectedEnvironment}", got "${environment ?? "missing"}"`,
    );
  }
  return {
    manifestPath,
    sha256,
    ...(environment ? { environment } : {}),
    ...(sourceSha ? { sourceSha } : {}),
  };
}

export function isServiceReleaseEnabled(
  service: SlopService,
  tier: SlopEnvironment,
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  switch (service) {
    case "Slopbot":
      return tier === "Production" && env.SLOPBOT_RELEASE === "enabled";
    case "RepositoryAccess":
      return tier === "Staging";
    case "Notify":
      return tier === "Production"
        ? env.SLOP_NOTIFY_RELEASE === "enabled"
        : env.SLOP_NOTIFY_STAGING_RELEASE === "enabled" || env.SLOP_NOTIFY_RELEASE === "enabled";
    case "FeeConverter":
      return tier === "Production" ? env.SLOP_FEE_CONVERTER_RELEASE === "enabled" : true;
    case "VettingBackup":
      return tier === "Production"
        ? env.SLOP_VETTING_BACKUP_RELEASE === "enabled"
        : env.SLOP_VETTING_BACKUP_STAGING_RELEASE === "enabled" || env.SLOP_VETTING_BACKUP_RELEASE === "enabled";
    case "VettingRetention":
      return tier === "Production"
        ? env.SLOP_VETTING_RETENTION_RELEASE === "enabled"
        : env.SLOP_VETTING_RETENTION_STAGING_RELEASE === "enabled" || env.SLOP_VETTING_RETENTION_RELEASE === "enabled";
    case "CardService":
      return tier === "Production" && env.SLOP_CARDS_RELEASE === "enabled" && env.SLOP_NOTIFY_RELEASE === "enabled";
    case "SubmissionFee":
    case "Referral":
      return tier === "Production";
    case "PaymentAttesters":
    case "VettingSandbox":
    case "IdentityWorker":
      return true;
    default: {
      const _exhaustive: never = service;
      throw new Error(`Unsupported service: ${String(_exhaustive)}`);
    }
  }
}

export function resolveSlopStatePrefix(
  stageTarget: StageTarget,
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const explicitPrefix = env.R2_STATE_PREFIX?.trim();
  if (explicitPrefix) {
    return explicitPrefix.endsWith("/") ? explicitPrefix : `${explicitPrefix}/`;
  }
  const ghEnv = env.SLOP_GITHUB_ENVIRONMENT?.trim();
  if (ghEnv && /^[a-z0-9-]+$/u.test(ghEnv)) {
    return `alchemy/${ghEnv}/`;
  }
  switch (stageTarget.kind) {
    case "production":
      return "alchemy/slop-production/";
    case "staging":
      return "alchemy/slop-staging/";
    case "preview":
    case "dev":
    case "test":
      return `alchemy/${stageTarget.stage}/`;
    default: {
      const _exhaustive: never = stageTarget;
      throw new Error(`Unsupported stage target: ${String(_exhaustive)}`);
    }
  }
}
