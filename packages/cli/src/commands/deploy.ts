import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";
import type { DeploymentReceipt, StageTarget } from "vibestack/alchemy";
import { defineCommand } from "../runner.ts";
import { normalizeOrigin } from "./verifyLive.ts";

interface DeploySummary {
  readonly action: "plan" | "deploy" | "destroy";
  readonly stage: StageTarget["stage"];
  readonly stageKind: StageTarget["kind"];
  readonly config: string;
  readonly adopt: boolean;
  readonly exitCode: number;
  readonly url?: string;
  readonly receipt?: DeploymentReceipt;
}

function findAlchemyBin(rootDir: string): string | undefined {
  const name = process.platform === "win32" ? "alchemy.cmd" : "alchemy";
  for (let dir = path.resolve(rootDir); ; ) {
    const candidate = path.join(dir, "node_modules", ".bin", name);
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

const ESC = String.fromCodePoint(0x1b);

function countChar(text: string, ch: string): number {
  let count = 0;
  for (const current of text) {
    if (current === ch) count += 1;
  }
  return count;
}

function sanitizeLogOutput(output: string): string {
  const unescaped = output
    .replace(/\\\//gu, "/")
    .replace(/\\u001[bB]/gu, ESC)
    .replace(/\\"/gu, '"')
    .replace(/\\[nrt\\]/gu, " ");
  return stripVTControlCharacters(unescaped);
}

function trimCandidatePunctuation(raw: string, openingMarker = ""): string {
  let candidate = raw.trim();
  while (candidate.length > 0) {
    if (/[.,;:!?)}]$/u.test(candidate)) {
      candidate = candidate.slice(0, -1);
      continue;
    }
    if (candidate.endsWith("]") && countChar(candidate, "]") > countChar(candidate, "[")) {
      candidate = candidate.slice(0, -1);
      continue;
    }
    if (openingMarker !== "" && candidate.endsWith(openingMarker)) {
      candidate = candidate.slice(0, -openingMarker.length);
      openingMarker = "";
      continue;
    }
    break;
  }
  return candidate;
}

function openingEmphasisMarker(text: string, index: number): string {
  const before = text.slice(0, index);
  for (const marker of ["**", "__", "~~", "*", "_", "~"]) {
    if (before.endsWith(marker)) return marker;
  }
  return "";
}

function isExcludedDeployHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === "alchemy.run" ||
    lower.endsWith(".alchemy.run") ||
    lower === "cloudflare.com" ||
    lower.endsWith(".cloudflare.com")
  );
}

function cleanOriginCandidate(raw: string, allowNonRootPath = false, openingMarker = ""): string | undefined {
  const candidate = trimCandidatePunctuation(raw, openingMarker);
  if (candidate.length === 0) return undefined;
  let origin = normalizeOrigin(candidate);
  if (!origin && allowNonRootPath) {
    const authority = candidate.replace(/^https?:\/\//iu, "").split(/[/?#]/u, 1)[0] ?? "";
    if (authority.includes("@")) return undefined;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return undefined;
      if (parsed.username !== "" || parsed.password !== "") return undefined;
      origin = normalizeOrigin(parsed.origin);
    } catch {
      return undefined;
    }
  }
  if (!origin) return undefined;
  if (isExcludedDeployHost(new URL(origin).hostname)) return undefined;
  return origin;
}

function extractDeployedUrl(output: string): string | undefined {
  const sanitized = sanitizeLogOutput(output);
  const keyed = [
    ...sanitized.matchAll(
      /(?:^|[^A-Za-z0-9_$-])["']?url["']?\s*[:=]\s*["']?(\*\*|__|~~|\*|_|~)?(https?:\/\/[^\s"'<>`\\]+)["']?(\s*,\s*["']?method["']?\s*:)?/gu,
    ),
  ];
  const matches = [...sanitized.matchAll(/https?:\/\/[^\s"'<>`\\]+/gu)];
  for (const allowNonRootPath of [false, true]) {
    for (const match of keyed.toReversed()) {
      if (match[3] !== undefined) continue;
      const origin = match[2] ? cleanOriginCandidate(match[2], allowNonRootPath, match[1] ?? "") : undefined;
      if (origin) return origin;
    }
    for (const match of keyed.toReversed()) {
      const origin = match[2] ? cleanOriginCandidate(match[2], allowNonRootPath, match[1] ?? "") : undefined;
      if (origin) return origin;
    }
    for (const match of matches.toReversed()) {
      const origin = cleanOriginCandidate(match[0], allowNonRootPath, openingEmphasisMarker(sanitized, match.index));
      if (origin) return origin;
    }
  }
  return undefined;
}

function defaultUrlForStage(target: StageTarget): string | undefined {
  if (target.kind === "production") return "https://slop.cash";
  if (target.kind === "staging") return "https://staging.slop.cash";
  return undefined;
}

export const deployCommand = defineCommand({
  name: "deploy",
  summary: "Plan, deploy, verify, or destroy Slop Cloudflare infrastructure via Alchemy",
  usage: "pnpm cli deploy [--stage <name>] [--dry-run] [--verify] [--destroy] [--adopt] [--url <url>] [--json]",
  flags: {
    stage: {
      kind: "string",
      short: "s",
      description: "Target stage (defaults to worktree-scoped dev_<user>_<worktree>)",
    },
    "dry-run": {
      kind: "boolean",
      description: "Run `alchemy plan` without mutating cloud resources",
    },
    verify: {
      kind: "boolean",
      description: "Verify live HTTP endpoints after deploy (or verify --url directly)",
    },
    destroy: {
      kind: "boolean",
      description: "Destroy non-retained resources for the target stage",
    },
    adopt: {
      kind: "boolean",
      description: "Pass --adopt to adopt existing Cloudflare resources safely",
    },
    url: {
      kind: "string",
      description: "Explicit base URL to verify when running --verify",
    },
  },
  run: async ({ flags, positionals }, ctx) => {
    if (positionals.length > 0) {
      return { ok: false, exitCode: 2, message: `Unexpected positional argument "${positionals[0] ?? ""}". Pass --stage <name> instead.` };
    }
    if (flags.stage !== undefined && flags.stage.trim() === "") {
      return { ok: false, message: "--stage must not be empty.", exitCode: 2 };
    }
    if (flags.url !== undefined && flags.url.trim() === "") {
      return { ok: false, message: "--url must not be empty.", exitCode: 2 };
    }
    if (flags["dry-run"] && flags.destroy) {
      return { ok: false, message: "Cannot combine --dry-run and --destroy.", exitCode: 2 };
    }
    if (flags.adopt && flags.destroy) {
      return { ok: false, message: "Cannot combine --adopt with --destroy.", exitCode: 2 };
    }
    if (flags.verify && (flags.destroy || flags["dry-run"])) {
      return { ok: false, message: "Cannot combine --verify with --dry-run or --destroy.", exitCode: 2 };
    }
    if (flags.url !== undefined && (flags.destroy || flags["dry-run"])) {
      return { ok: false, message: "--url cannot be combined with --destroy or --dry-run.", exitCode: 2 };
    }
    if (flags.url !== undefined && !flags.verify) {
      return { ok: false, message: "--url only takes effect with --verify.", exitCode: 2 };
    }

    const verifyUrl = flags.url === undefined ? undefined : normalizeOrigin(flags.url);
    if (flags.url !== undefined && verifyUrl === undefined) {
      return { ok: false, message: `Invalid --url "${flags.url}".`, exitCode: 2 };
    }
    const { resolveStage, verifyDeploymentEndpoints } = await import("vibestack/alchemy");
    const configPath = path.join(ctx.rootDir, "alchemy.run.ts");
    const target = resolveStage({ stage: flags.stage, cwd: ctx.rootDir });

    if (flags.verify && verifyUrl !== undefined && !flags.destroy && !flags["dry-run"]) {
      const receipt = await verifyDeploymentEndpoints(
        verifyUrl,
        [
          { path: "/", expectedStatus: 200, expectedHeaders: { "x-content-type-options": /^nosniff$/i } },
          { path: "/SKILL.md", expectedStatus: 200, expectedHeaders: { "x-content-type-options": /^nosniff$/i } },
          { path: "/.well-known/agent-skills/index.json", expectedStatus: 200, expectedHeaders: { "x-content-type-options": /^nosniff$/i } },
          {
            path: "/api/v1/project-session",
            expectedStatus: 200,
            expectedHeaders: { "x-content-type-options": /^nosniff$/i, "cache-control": /no-store/i },
            expectJson: (parsed) => (typeof parsed === "object" && parsed !== null && "session" in parsed ? true : "expected project-session payload"),
          },
        ],
        { throwOnFailure: false },
      );
      const data: DeploySummary = {
        action: "deploy",
        stage: target.stage,
        stageKind: target.kind,
        config: path.relative(ctx.rootDir, configPath),
        adopt: Boolean(flags.adopt),
        exitCode: receipt.ok ? 0 : 1,
        url: verifyUrl,
        receipt,
      };
      return receipt.ok
        ? { ok: true, data, lines: [`verified ${verifyUrl} (${String(receipt.probes.length)} probe(s) ok)`] }
        : { ok: false, message: `Verification failed for ${verifyUrl}.`, exitCode: 1, data };
    }

    if (!fs.existsSync(configPath)) {
      return { ok: false, message: `No alchemy.run.ts found in ${ctx.rootDir}.`, exitCode: 1 };
    }

    const alchemyBin = findAlchemyBin(ctx.rootDir);
    if (!alchemyBin) {
      return { ok: false, message: "alchemy binary not found in node_modules/.bin. Run pnpm install.", exitCode: 1 };
    }

    const action: DeploySummary["action"] = flags["dry-run"] ? "plan" : flags.destroy ? "destroy" : "deploy";
    const adopt = action !== "destroy" && (flags.adopt || target.kind === "staging" || target.kind === "production");
    const args = ["--fast-distilled", action, "--stage", target.stage, "--config", configPath];
    if (adopt) args.push("--adopt");
    if (action !== "plan") args.push("--yes", "--no-input");
    if (ctx.json) args.push("--log-format", "json");

    const captureOutput = ctx.json || (flags.verify && !flags.url && action === "deploy");
    const result = spawnSync(alchemyBin, args, {
      cwd: ctx.rootDir,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, ALCHEMY_FAST_DISTILLED: "1", ALCHEMY_STAGE: target.stage },
      stdio: captureOutput ? ["ignore", "pipe", "pipe"] : "inherit",
    });

    if (captureOutput && !ctx.json) {
      if (result.stdout) ctx.io.writeOut(result.stdout);
      if (result.stderr) ctx.io.writeErr(result.stderr);
    }

    if (result.error) {
      return { ok: false, message: result.error.message, exitCode: 1 };
    }

    const exitCode = result.status ?? 1;
    const combinedOutput = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
    const detectedUrl =
      action === "destroy" ? undefined : (verifyUrl ?? extractDeployedUrl(combinedOutput) ?? defaultUrlForStage(target));

    if (exitCode !== 0) {
      const data: DeploySummary = {
        action,
        stage: target.stage,
        stageKind: target.kind,
        config: path.relative(ctx.rootDir, configPath),
        adopt,
        exitCode,
        ...(detectedUrl ? { url: detectedUrl } : {}),
      };
      return {
        ok: false,
        message: `alchemy ${action} for stage "${target.stage}" exited with code ${String(exitCode)}.`,
        exitCode,
        data,
      };
    }

    let receipt: DeploymentReceipt | undefined;
    if (flags.verify && action === "deploy") {
      if (!detectedUrl) {
        return {
          ok: false,
          message: "Post-deploy verification requested (--verify), but no deployed URL was detected. Pass --url <url> explicitly.",
          exitCode: 1,
        };
      }
      receipt = await verifyDeploymentEndpoints(
        detectedUrl,
        [
          { path: "/", expectedStatus: 200, expectedHeaders: { "x-content-type-options": /^nosniff$/i } },
          { path: "/SKILL.md", expectedStatus: 200, expectedHeaders: { "x-content-type-options": /^nosniff$/i } },
          { path: "/.well-known/agent-skills/index.json", expectedStatus: 200, expectedHeaders: { "x-content-type-options": /^nosniff$/i } },
          {
            path: "/api/v1/project-session",
            expectedStatus: 200,
            expectedHeaders: { "x-content-type-options": /^nosniff$/i, "cache-control": /no-store/i },
            expectJson: (parsed) => (typeof parsed === "object" && parsed !== null && "session" in parsed ? true : "expected project-session payload"),
          },
        ],
        { throwOnFailure: false },
      );
    }

    const data: DeploySummary = {
      action,
      stage: target.stage,
      stageKind: target.kind,
      config: path.relative(ctx.rootDir, configPath),
      adopt,
      exitCode,
      ...(detectedUrl ? { url: detectedUrl } : {}),
      ...(receipt ? { receipt } : {}),
    };

    if (receipt && !receipt.ok) {
      return { ok: false, message: `Post-deploy verification failed for ${detectedUrl}.`, exitCode: 1, data };
    }

    return {
      ok: true,
      data,
      lines: [`alchemy ${action} succeeded for stage ${target.stage}${detectedUrl ? ` (${detectedUrl})` : ""}`],
    };
  },
});
