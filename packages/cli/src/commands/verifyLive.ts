import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { DeploymentReceipt, EndpointCheck } from "vibestack/alchemy";
import { defineCommand } from "../runner.ts";

interface VerifyLiveSummary {
  readonly stage: string;
  readonly siteUrl: string;
  readonly identityUrl?: string;
  readonly manifestSha256?: string;
  readonly siteReceipt: DeploymentReceipt;
  readonly identityReceipt?: DeploymentReceipt;
}

function defaultOriginsForStage(stage: string): { readonly siteUrl?: string; readonly identityUrl?: string } {
  if (stage === "production" || stage === "prod") {
    return { siteUrl: "https://slop.cash", identityUrl: "https://identity.slop.cash" };
  }
  if (stage === "staging") {
    return { siteUrl: "https://staging.slop.cash", identityUrl: "https://identity-staging.slop.cash" };
  }
  return {};
}

export function normalizeOrigin(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.includes("?") || trimmed.includes("#") || trimmed.includes("@")) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return undefined;
    if (parsed.username !== "" || parsed.password !== "") return undefined;
    if (parsed.pathname !== "/" || parsed.search !== "" || parsed.hash !== "") return undefined;
    const hostname = parsed.hostname;
    if (!hostname.startsWith("[")) {
      const labels = hostname.endsWith(".") ? hostname.slice(0, -1).split(".") : hostname.split(".");
      if (hostname.length > 253 || labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/iu.test(label))) {
        return undefined;
      }
    }
    return parsed.origin;
  } catch {
    return undefined;
  }
}

const IDENTITY_REFUSALS: readonly string[] = ["invalid_request", "https_required"];

function projectSessionCheck(): EndpointCheck {
  return {
    path: "/api/v1/project-session",
    expectedStatus: 200,
    expectedHeaders: {
      "x-content-type-options": /^nosniff$/i,
      "cache-control": /no-store/i,
    },
    expectJson: (parsed) =>
      typeof parsed === "object" && parsed !== null && "session" in parsed
        ? true
        : `expected a project-session payload with a session key, got ${JSON.stringify(parsed).slice(0, 200)}`,
  };
}

function identityCheck(): EndpointCheck {
  return {
    path: "/v1/oauth/authorize",
    expectedStatus: 400,
    expectedHeaders: {
      "x-content-type-options": /^nosniff$/i,
      "cache-control": /no-store/i,
    },
    expectJson: (parsed) =>
      typeof parsed === "object" &&
      parsed !== null &&
      "error" in parsed &&
      IDENTITY_REFUSALS.some((code) => parsed.error === code)
        ? true
        : `expected an identity refusal (${IDENTITY_REFUSALS.join(", ")}), got ${JSON.stringify(parsed).slice(0, 200)}`,
  };
}

export const verifyLiveCommand = defineCommand({
  name: "verify-live",
  summary: "Verify live Slop site and identity endpoints and optional release manifest integrity",
  usage: "pnpm cli verify-live [--url <origin>] [--identity-url <origin>] [--stage <name>] [--manifest <path>] [--json]",
  flags: {
    url: {
      kind: "string",
      short: "u",
      description: "Site origin to probe (defaults to stage origin for staging/production)",
    },
    "identity-url": {
      kind: "string",
      description: "Identity worker origin to probe (defaults to stage identity origin)",
    },
    stage: {
      kind: "string",
      short: "s",
      description: "Target stage (staging, production, or dev)",
    },
    manifest: {
      kind: "string",
      short: "m",
      description: "Optional path to release-manifest.json to hash and attach to the receipt",
    },
  },
  run: async ({ flags, positionals }, ctx) => {
    if (positionals.length > 0) {
      return { ok: false, exitCode: 2, message: `Unexpected positional argument "${positionals[0] ?? ""}". Pass --url <origin> instead.` };
    }
    for (const [name, value] of [
      ["--url", flags.url],
      ["--stage", flags.stage],
      ["--identity-url", flags["identity-url"]],
      ["--manifest", flags.manifest],
    ] as const) {
      if (value !== undefined && value.trim() === "") {
        return { ok: false, message: `${name} must not be empty.`, exitCode: 2 };
      }
    }

    const { resolveStage, verifyDeploymentEndpoints } = await import("vibestack/alchemy");
    const target = resolveStage({ stage: flags.stage, cwd: ctx.rootDir });
    const defaults = defaultOriginsForStage(target.kind === "production" ? "production" : target.kind === "staging" ? "staging" : target.stage);

    const rawSiteUrl = flags.url ?? defaults.siteUrl;
    if (!rawSiteUrl) {
      return {
        ok: false,
        message: "Pass --url <origin> (or --stage staging|production) to verify live endpoints.",
        exitCode: 2,
      };
    }

    const siteUrl = normalizeOrigin(rawSiteUrl);
    if (!siteUrl) {
      return { ok: false, message: `Invalid site URL "${rawSiteUrl}".`, exitCode: 2 };
    }

    const rawIdentityUrl = flags["identity-url"] ?? (flags.url ? undefined : defaults.identityUrl);
    const identityUrl = rawIdentityUrl ? normalizeOrigin(rawIdentityUrl) : undefined;
    if (rawIdentityUrl && !identityUrl) {
      return { ok: false, message: `Invalid identity URL "${rawIdentityUrl}".`, exitCode: 2 };
    }

    let manifestSha256: string | undefined;
    if (flags.manifest) {
      const resolvedManifest = path.resolve(ctx.cwd, flags.manifest);
      let manifestBytes: Buffer;
      try {
        if (!fs.statSync(resolvedManifest).isFile()) {
          return { ok: false, message: `Manifest path is not a file: ${resolvedManifest}`, exitCode: 1 };
        }
        manifestBytes = fs.readFileSync(resolvedManifest);
      } catch {
        return { ok: false, message: `Manifest file not found: ${resolvedManifest}`, exitCode: 1 };
      }
      manifestSha256 = createHash("sha256").update(manifestBytes).digest("hex");
    }

    const siteChecks: readonly EndpointCheck[] = [
      { path: "/", expectedStatus: 200, expectedHeaders: { "x-content-type-options": /^nosniff$/i } },
      { path: "/SKILL.md", expectedStatus: 200, expectedHeaders: { "x-content-type-options": /^nosniff$/i } },
      { path: "/.well-known/agent-skills/index.json", expectedStatus: 200, expectedHeaders: { "x-content-type-options": /^nosniff$/i } },
      projectSessionCheck(),
    ];

    const siteReceipt = await verifyDeploymentEndpoints(siteUrl, siteChecks, {
      throwOnFailure: false,
      ...(manifestSha256 ? { assetHash: manifestSha256 } : {}),
    });

    let identityReceipt: DeploymentReceipt | undefined;
    if (identityUrl) {
      identityReceipt = await verifyDeploymentEndpoints(
        identityUrl,
        [identityCheck()],
        { throwOnFailure: false },
      );
    }

    const ok = siteReceipt.ok && (identityReceipt === undefined || identityReceipt.ok);
    const data: VerifyLiveSummary = {
      stage: target.stage,
      siteUrl,
      ...(identityUrl ? { identityUrl } : {}),
      ...(manifestSha256 ? { manifestSha256 } : {}),
      siteReceipt,
      ...(identityReceipt ? { identityReceipt } : {}),
    };

    if (!ok) {
      return {
        ok: false,
        message: `Live verification failed for ${siteUrl}${identityUrl ? ` / ${identityUrl}` : ""}.`,
        exitCode: 1,
        data,
      };
    }

    const probeCount = siteReceipt.probes.length + (identityReceipt?.probes.length ?? 0);
    return {
      ok: true,
      data,
      lines: [
        `verified ${siteUrl}${identityUrl ? ` and ${identityUrl}` : ""} (${String(probeCount)} probe(s) ok)`,
      ],
    };
  },
});
