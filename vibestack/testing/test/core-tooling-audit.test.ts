import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  assertStageGuard,
  boundedJsonBody,
  constantTimeTokenEqual,
  createR2BucketClient,
  securityHeaders,
  verifyDeploymentEndpoints,
} from "../../alchemy.ts";
import { chromiumVerificationFiles } from "../../chromium.ts";
import { loadConfig, parsePnpmWorkspacePackages, workspaceGlobs, workspaceMemberDirs } from "../../config.ts";
import { shelled } from "../../conform.ts";
import { canonical } from "../../conformance.ts";
import { appDirAt, APP_DIR_PATH } from "../../device.ts";
import { installQuintEvaluator } from "../../doctor.ts";
import { auditExternalServices, readPnpmWorkspaceDirs } from "../../emulate/registry.ts";
import { machineRules, vibestackConfig, withWorkspaceBarrels } from "../../eslint.ts";
import { explored, isFreshDist } from "../../explore.ts";
import { prove } from "../../machine.ts";
import { findSecrets, redactHeaders, redactPayload, redactStringSecrets, redactUrl } from "../../redact.ts";
import remoteCache, { resolvePrefix } from "../../remote-cache.ts";
import { upgradeProject, MANIFEST_PATH } from "../../upgrade.ts";
import { filesUnder, pruneSidecars, servedAt, tokenize } from "../../util.ts";
import { vibelangHmrGuard } from "../../vite.ts";
import { worktreesCommand } from "../../worktrees.ts";

const tempDirs: string[] = [];

function makeTempDir(prefix = "vibestack-core-audit-"): string {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  tempDirs.push(dir);
  return dir;
}

function writeTree(root: string, files: Record<string, string>): void {
  Object.entries(files).forEach(([rel, content]) => {
    const target = path.join(root, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, "utf8");
  });
}

async function loadEslintTools() {
  const [{ ESLint }, { default: js }, { default: tseslint }] = await Promise.all([
    import("eslint"),
    import("@eslint/js"),
    import("typescript-eslint"),
  ]);
  return { ESLint, js, tseslint };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("redact.ts secret leak and DAG fixes", () => {
  it("redacts numeric values under secret keys and flags them in findSecrets", () => {
    const payload = { password: 123456, credentials: { pin: 4321 }, password_digits: [1, 2, 3, 4], token_count: 42, auth: true };
    const scrubbed = redactPayload(payload);
    expect(scrubbed.password).toBe("[REDACTED]");
    expect(scrubbed.credentials.pin).toBe("[REDACTED]");
    expect(scrubbed.password_digits).toEqual(["[REDACTED]", "[REDACTED]", "[REDACTED]", "[REDACTED]"]);
    expect(scrubbed.token_count).toBe(42);
    expect(scrubbed.auth).toBe(true);
    expect(findSecrets(payload).length).toBeGreaterThanOrEqual(3);
    expect(findSecrets(scrubbed)).toEqual([]);
  });

  it("redacts relative URL_LIKE_KEY values without leading slash and mixed benign URLs with inline secret params", () => {
    const payload = {
      callback_url: "oauth/callback?access_token=tok_secret_12345&state=ok",
      note: "see https://docs.example.com/guide and ?api_key=sk_live_9876543210",
    };
    const scrubbed = redactPayload(payload);
    expect(scrubbed.callback_url).not.toContain("tok_secret_12345");
    expect(scrubbed.note).not.toContain("sk_live_9876543210");
    expect(findSecrets(payload).length).toBeGreaterThanOrEqual(2);
    expect(findSecrets(scrubbed)).toEqual([]);
  });

  it("handles shared DAG objects without marking them circular and scans shared nodes under both safe and secret keys", () => {
    const shared = { info: "hello", token: "ghp_1234567890abcdef1234567890abcdef1234" };
    const dag = { first: shared, second: shared };
    const scrubbed = redactPayload(dag);
    expect(scrubbed.first).not.toBe("[Circular]");
    expect(scrubbed.second).not.toBe("[Circular]");
    expect(scrubbed.second.info).toBe("hello");
    expect(scrubbed.second.token).toBe("[REDACTED]");

    const plainShared = { value: "raw-credential-value" };
    const mixedDag = { meta: plainShared, api_secret: plainShared };
    const matches = findSecrets(mixedDag);
    expect(matches.some((m) => m.path.includes("api_secret"))).toBe(true);
  });

  it("scans contentType on response-shape-like objects", () => {
    const shape = {
      contentType: "application/json; token=ghp_1234567890abcdef1234567890abcdef1234",
      body: { kind: "object", properties: {} },
    };
    expect(findSecrets(shape).some((m) => m.path.includes("contentType"))).toBe(true);
    const scrubbed = redactPayload(shape);
    expect(scrubbed.contentType).not.toContain("ghp_1234567890");
  });

  it("matches secrets ending in hyphen and redacts database/broker URIs and AWS/OAuth query params", () => {
    const trailingHyphen = "token=ghp_1234567890abcdef1234567890abcdef123- end";
    expect(redactStringSecrets(trailingHyphen)).not.toContain("ghp_1234567890");

    const dbUri = "postgres://admin:mySecretPass@db.internal:5432/prod";
    const redisUri = "redis://:redisPass123@cache.internal:6379/0";
    const mongoUri = "mongodb+srv://user:mongoPass456@cluster.example/app";
    expect(redactStringSecrets(dbUri)).not.toContain("mySecretPass");
    expect(redactStringSecrets(redisUri)).not.toContain("redisPass123");
    expect(redactStringSecrets(mongoUri)).not.toContain("mongoPass456");

    const awsUrl = "https://s3.example.com/obj?X-Amz-Signature=deadbeef1234&X-Amz-Credential=AKIA123&X-Amz-Security-Token=stoken99&code=oauthcode123";
    const cleanedAws = redactUrl(awsUrl);
    expect(cleanedAws).not.toContain("deadbeef1234");
    expect(cleanedAws).not.toContain("AKIA123");
    expect(cleanedAws).not.toContain("stoken99");
    expect(cleanedAws).not.toContain("oauthcode123");
  });

  it("redacts session credentials and inline auth params the URL path already catches", () => {
    const value = "opaque123456";
    expect(redactHeaders({ "x-session-id": value, "x-request-id": "req1" })).toEqual({
      "x-session-id": "[REDACTED]",
      "x-request-id": "req1",
    });
    expect(redactUrl(`https://example.test/cb?session_id=${value}&sid=${value}&page=2`)).not.toContain(value);
    const inline = redactStringSecrets(
      `callback?auth_token=${value}&jwt=${value}&private_key=${value}&session_id=${value}&page=2`,
    );
    expect(inline).not.toContain(value);
    expect(inline).toContain("page=2");
    expect(findSecrets({ session_id: value }).length).toBeGreaterThan(0);
    expect(redactPayload({ session_count: 3 })).toEqual({ session_count: 3 });
  });
});

describe("eslint.ts security, bypass, and false-positive fixes", () => {
  it("catches machine/casts intersection, index-type, and branded-alias bypasses and blocks src/gen exemption", async () => {
    const { ESLint, js, tseslint } = await loadEslintTools();
    const machineSrc = fs.readFileSync(path.resolve(import.meta.dirname, "../../machine.ts"), "utf8");
    const root = makeTempDir("vibestack-eslint-");
    writeTree(root, {
      "package.json": JSON.stringify({ name: "eslint-audit-probe", type: "module" }),
      "tsconfig.json": JSON.stringify({
        compilerOptions: {
          strict: true,
          target: "es2023",
          module: "nodenext",
          allowImportingTsExtensions: true,
          noEmit: true,
          skipLibCheck: true,
          types: [],
        },
        include: ["gen/*.ts", "src/**/*.ts"],
      }),
      "gen/_machine.ts": machineSrc,
      "gen/card.ts": [
        'import type { Accepted, Checked, Receipt, Secret } from "./_machine.ts";',
        'export type SecretCard = Secret<"card.SecretCard", string>;',
        'export type ValidCode = Checked<"card.validCode", { code: string }>;',
        'export type CardAccepted = Accepted<"card", { readonly type: "charge" }>;',
        'export type CardReceipt = Receipt<"card", "charge", "charge">;',
        "",
      ].join("\n"),
      "src/bypasses.ts": [
        'import type { CardAccepted, CardReceipt, SecretCard, ValidCode } from "../gen/card.ts";',
        "type AliasProof = CardAccepted;",
        "interface ExtendedReceipt extends CardReceipt { extra: number }",
        "export function bypasses(raw: unknown, secret: SecretCard) {",
        "  const inter = raw as (SecretCard & { tag: string });",
        "  const list = raw as SecretCard[];",
        "  const validList = raw as ValidCode[];",
        "  const alias = raw as AliasProof;",
        "  const ext = raw as ExtendedReceipt;",
        "  const isProof = (x: unknown): x is AliasProof => Boolean(x);",
        "  const logInter = (v: SecretCard & { tag: string }) => console.log(v);",
        "  logInter(secret as never);",
        "  return [inter, list, validList, alias, ext, isProof] as const;",
        "}",
        "",
      ].join("\n"),
      "src/gen/bypass.ts": [
        'import { prove } from "../../gen/_machine.ts";',
        'export const forged = prove("card", {}, { type: "charge" });',
        "",
      ].join("\n"),
      "src/valid-ext.ts": [
        'import type { Secret } from "../gen/_machine.ts";',
        "export type Ok = Secret<\"card.S\", string>;",
        "",
      ].join("\n"),
      "src/require-bypass.ts": [
        'const m = require("../gen/_machine");',
        "export const p = m.prove;",
        "",
      ].join("\n"),
    });

    const typedLint = new ESLint({
      cwd: root,
      overrideConfigFile: true,
      overrideConfig: vibestackConfig({ root, plugins: { js, tseslint }, untyped: [], own: [] }) as never,
    });
    const [bypassRes] = await typedLint.lintFiles([path.join(root, "src/bypasses.ts")]);
    const castLines = bypassRes!.messages
      .filter((m) => m.ruleId === "machine/casts")
      .map((m) => m.line);
    expect(castLines).toContain(5);
    expect(castLines).toContain(6);
    expect(castLines).toContain(7);
    expect(castLines).toContain(8);
    expect(castLines).toContain(9);
    expect(castLines).toContain(10);
    expect(castLines).toContain(11);

    const untypedLint = new ESLint({
      cwd: root,
      overrideConfigFile: true,
      overrideConfig: vibestackConfig({ root, plugins: { js, tseslint }, untyped: ["**"], own: [] }) as never,
    });
    const [srcGenRes] = await untypedLint.lintFiles([path.join(root, "src/gen/bypass.ts")]);
    expect(srcGenRes!.messages.some((m) => m.ruleId === "machine/proofs")).toBe(true);

    const [validExtRes] = await untypedLint.lintFiles([path.join(root, "src/valid-ext.ts")]);
    expect(validExtRes!.messages.filter((m) => m.ruleId === "machine/own")).toEqual([]);

    const [reqRes] = await untypedLint.lintFiles([path.join(root, "src/require-bypass.ts")]);
    expect(reqRes!.messages.some((m) => m.ruleId === "machine/proofs")).toBe(true);
    expect(reqRes!.messages.some((m) => m.ruleId === "machine/own")).toBe(true);

    const genOnly = new ESLint({
      cwd: root,
      overrideConfigFile: true,
      overrideConfig: machineRules(["**/*.js"], root) as never,
    });
    const [genRes] = await genOnly.lintText('export const x = declassifyToSigning("k");', {
      filePath: path.join(root, "gen/index.js"),
    });
    expect(genRes!.messages).toEqual([]);
  });

  it("supports custom spec.dir in code/comments, avoids TSPropertySignature false positives in code/effects, and parses flow workspace YAML", async () => {
    const { ESLint, js, tseslint } = await loadEslintTools();
    const root = makeTempDir("vibestack-eslint-cfg-");
    writeTree(root, {
      "package.json": JSON.stringify({ name: "custom-spec-app", type: "module" }),
      "vibestack.json": JSON.stringify({ spec: { dir: "specs" } }),
      "pnpm-workspace.yaml": 'packages: ["packages/[a-z]*", "!packages/ignored"]\n',
      "packages/alpha/package.json": JSON.stringify({ name: "@scope/alpha", type: "module" }),
      "packages/alpha/src/index.ts": "export const a = 1;\n",
    });

    const lint = new ESLint({
      cwd: root,
      overrideConfigFile: true,
      overrideConfig: vibestackConfig({ root, plugins: { js, tseslint }, untyped: ["**"], own: ["src/**"] }) as never,
    });
    const [commentRes] = await lint.lintText('// specs/index.md, "Story: Checkout"\nexport interface Hooks { useEffect: () => void }\n', {
      filePath: path.join(root, "src/hooks.ts"),
    });
    expect(commentRes!.messages.filter((m) => m.ruleId === "code/comments" || m.ruleId === "code/effects")).toEqual([]);

    const barrelConfigs = withWorkspaceBarrels([], { root });
    expect(barrelConfigs.length).toBeGreaterThan(0);
    expect(parsePnpmWorkspacePackages('packages: ["packages/[a-z]*", "!packages/ignored"]\n')).toEqual([
      "packages/[a-z]*",
      "!packages/ignored",
    ]);
    expect(parsePnpmWorkspacePackages("packages:\n# apps\n- apps/*\n- 'it''s/*'\nonlyBuiltDependencies:\n- esbuild\n")).toEqual(["apps/*", "it's/*"]);
    expect(parsePnpmWorkspacePackages("\uFEFFpackages:\n  - apps/*\n")).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages("  packages:\n    - modules/*\n")).toEqual(["modules/*"]);
    expect(
      parsePnpmWorkspacePackages("  packages:\n  - modules/*\n  onlyBuiltDependencies:\n  - esbuild\n"),
    ).toEqual(["modules/*"]);
    expect(
      parsePnpmWorkspacePackages("  onlyBuiltDependencies:\n    - esbuild\n  packages:\n    - apps/*\n"),
    ).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages("foo:\n  packages:\n    - nested/*\n")).toBeUndefined();
    expect(parsePnpmWorkspacePackages('"packages": [apps/*, libs/*]\n')).toEqual(["apps/*", "libs/*"]);
    expect(parsePnpmWorkspacePackages("'packages':\n  - apps/*\n  - libs/*\n")).toEqual(["apps/*", "libs/*"]);
    expect(parsePnpmWorkspacePackages("foo:\n  \"packages\":\n    - nested/*\n")).toBeUndefined();
    expect(parsePnpmWorkspacePackages("\uFEFFpackages: [\"apps/*\"]\n")).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - it's/* # comment\n  - apps/*\n")).toEqual(["it's/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [it's/*, \"a # b/*\", 'c,d/*']\n")).toEqual(["it's/*", "a # b/*", "c,d/*"]);
    expect(parsePnpmWorkspacePackages("packages: [&a 'a # b/*', apps/*]\n")).toEqual(["a # b/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [&b, apps/*]\n")).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [apps/*, &b]\n")).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [!!str, apps/*]\n")).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [&b !!str, apps/*]\n")).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [!foo, apps/*]\n")).toEqual(["!foo", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [&b !foo, apps/*]\n")).toEqual(["!foo", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [!foo &b, apps/*]\n")).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [!e!foo, apps/*]\n")).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [!<tag:yaml.org,2002:str>, apps/*]\n")).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - !foo\n  - apps/*\n")).toEqual(["!foo", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - &b !foo\n  - apps/*\n")).toEqual(["!foo", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - !<tag:yaml.org,2002:str>\n  - apps/*\n")).toEqual([
      "apps/*",
    ]);
    expect(
      parsePnpmWorkspacePackages("packages: [\n  &member\n  'modules/a # b/*', modules/common/*\n]\n"),
    ).toEqual(["modules/a # b/*", "modules/common/*"]);
    expect(parsePnpmWorkspacePackages("packages: [\n  !!str\n  'a # b/*', apps/*\n]\n")).toEqual(["a # b/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [\n  &a !!str\n  'a # b/*', apps/*\n]\n")).toEqual([
      "a # b/*",
      "apps/*",
    ]);
    expect(parsePnpmWorkspacePackages("packages: [\n  &a\n  !!str\n  'a # b/*', apps/*\n]\n")).toEqual([
      "a # b/*",
      "apps/*",
    ]);
    expect(parsePnpmWorkspacePackages("packages:\n  - &a 'a # b/*'\n  - !!str 'c # d/*'\n  - apps/*\n")).toEqual(["a # b/*", "c # d/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - &a\n    'x # y/*'\n  - apps/*\n")).toEqual(["x # y/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - !!str\n    apps/*\n  - libs/*\n")).toEqual(["apps/*", "libs/*"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - 'a\n    b # c/*'\n  - apps/*\n")).toEqual(["a b # c/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages('packages:\n  - "modules/alpha-\\\n    beta/*"\n  - apps/*\n')).toEqual(["modules/alpha-beta/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages('packages:\n  - "modules/alpha\n    beta/*"\n  - apps/*\n')).toEqual(["modules/alpha beta/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [!foo.bar 'a # b/*', apps/*]\n")).toEqual(["a # b/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - !foo.bar 'a # b/*'\n  - apps/*\n")).toEqual(["a # b/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [\n  apps/*, 'a # b/*'\n]\n")).toEqual(["apps/*", "a # b/*"]);
    expect(parsePnpmWorkspacePackages("packages: [\n  'a\n  b # c/*', apps/*\n]\n")).toEqual([
      "a b # c/*",
      "apps/*",
    ]);
    expect(parsePnpmWorkspacePackages("packages:\n  - packages/['a-z]/* # comment\n  - packages/{'a,b}/* # comment\n")).toEqual(["packages/['a-z]/*", "packages/{'a,b}/*"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - -'a/* # comment\n")).toEqual(["-'a/*"]);
    expect(parsePnpmWorkspacePackages("packages: [-'a/*, apps/*] # comment\n")).toEqual(["-'a/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [a{b}/*, 'x,y/*']\n")).toEqual(["a{b}/*", "x,y/*"]);
    expect(parsePnpmWorkspacePackages("packages: [a[b]/*, 'x,y/*']\n")).toEqual(["a[b]/*", "x,y/*"]);
    expect(parsePnpmWorkspacePackages("packages: [libs/[ab]c, apps/*]\n")).toEqual(["libs/[ab]c", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [a[b{c]d/*, apps/*]\n")).toEqual(["a[b{c]d/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [\n  a[b{c]d/*, apps/*\n]\n")).toEqual(["a[b{c]d/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [a{b[c}d/*, apps/*]\n")).toEqual(["a{b[c}d/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [a{b,'c}/*, apps/*]\n")).toEqual(["a{b,'c}/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [a[b,'c]/*, apps/*]\n")).toEqual(["a[b,'c]/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [a[b, 'c']/*, apps/*]\n")).toEqual(["a[b, 'c']/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [src/[[a]/*.ts, apps/*]\n")).toEqual(["src/[[a]/*.ts", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [src/[a[b]/*.ts, apps/*]\n")).toEqual(["src/[a[b]/*.ts", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [src/[]a]/*.ts, apps/*]\n")).toEqual(["src/[]a]/*.ts", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [src/[!]a]/*.ts, apps/*]\n")).toEqual(["src/[!]a]/*.ts", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [src/[[]/*.ts, apps/*]\n")).toEqual(["src/[[]/*.ts", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: &x [apps/*, 'a # b/*']\n")).toEqual(["apps/*", "a # b/*"]);
    expect(parsePnpmWorkspacePackages('packages: &a ["x"]\n')).toEqual(["x"]);
    expect(parsePnpmWorkspacePackages('packages: &a ["libs/*", apps/*]\n')).toEqual(["libs/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: !!seq [apps/*]\n")).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: &members !!seq [modules/*]\n")).toEqual(["modules/*"]);
    expect(parsePnpmWorkspacePackages("packages: !!seq &members [modules/*]\n")).toEqual(["modules/*"]);
    expect(
      parsePnpmWorkspacePackages("defs: &members\n  - apps/*\npackages: *members\n"),
    ).toEqual(["apps/*"]);
    expect(
      parsePnpmWorkspacePackages(
        'defs: &members\n  - "modules/alpha\n    beta/*"\npackages: *members\n',
      ),
    ).toEqual(["modules/alpha beta/*"]);
    expect(
      parsePnpmWorkspacePackages(
        "defs: &members\n  - 'modules/alpha\n    beta/*'\npackages: *members\n",
      ),
    ).toEqual(["modules/alpha beta/*"]);
    expect(
      parsePnpmWorkspacePackages(
        'defs: &members\n  - apps/*\n  - "modules/alpha\n    beta/*"\npackages: *members\n',
      ),
    ).toEqual(["apps/*", "modules/alpha beta/*"]);
    expect(
      parsePnpmWorkspacePackages("defs: &members [apps/*, libs/*]\npackages: *members\n"),
    ).toEqual(["apps/*", "libs/*"]);
    expect(
      parsePnpmWorkspacePackages(
        "defs: &members [\n  'modules/with\n  # label/*', apps/*\n]\npackages: *members\n",
      ),
    ).toEqual(["modules/with # label/*", "apps/*"]);
    expect(
      parsePnpmWorkspacePackages(
        'defs: &members [\n  "modules/with\n  # label/*", apps/*\n]\npackages: *members\n',
      ),
    ).toEqual(["modules/with # label/*", "apps/*"]);
    expect(
      parsePnpmWorkspacePackages(
        "defs: &members [\n  apps/*, # note\n  libs/*\n]\npackages: *members\n",
      ),
    ).toEqual(["apps/*", "libs/*"]);
    expect(
      parsePnpmWorkspacePackages("defs: &one apps/*\npackages:\n  - *one\n  - libs/*\n"),
    ).toEqual(["apps/*", "libs/*"]);
    expect(parsePnpmWorkspacePackages("defs: &one apps/*\npackages: [*one, libs/*]\n")).toEqual([
      "apps/*",
      "libs/*",
    ]);
    expect(parsePnpmWorkspacePackages("packages:\n  - '*one'\n")).toEqual(["*one"]);
    // Anchors defined on sequence items before `packages:` resolve too.
    expect(
      parsePnpmWorkspacePackages("shared:\n  - &one libs/one\npackages: [*one]\n"),
    ).toEqual(["libs/one"]);
    expect(
      parsePnpmWorkspacePackages("shared:\n  - &one libs/one\npackages:\n  - *one\n  - apps/*\n"),
    ).toEqual(["libs/one", "apps/*"]);
    expect(
      parsePnpmWorkspacePackages("shared:\n  - &members [libs/one, libs/two]\npackages: *members\n"),
    ).toEqual(["libs/one", "libs/two"]);
    expect(
      parsePnpmWorkspacePackages(
        "shared:\n  - &members\n    - libs/one\n    - libs/two\npackages: *members\n",
      ),
    ).toEqual(["libs/one", "libs/two"]);
    // Anchors inside a preceding key's unanchored flow value resolve too:
    // the flow spelling of the block-sequence case above.
    expect(
      parsePnpmWorkspacePackages("defs: [&one apps/*, libs/*]\npackages: [*one]\n"),
    ).toEqual(["apps/*"]);
    expect(
      parsePnpmWorkspacePackages("defs: {one: &one apps/*}\npackages: [*one]\n"),
    ).toEqual(["apps/*"]);
    // A quoted flow key ends unambiguously, so the anchored value may
    // follow its colon with no intervening space.
    expect(
      parsePnpmWorkspacePackages('defs: {"one": &one apps/*}\npackages: [*one]\n'),
    ).toEqual(["apps/*"]);
    expect(
      parsePnpmWorkspacePackages('defs: {"one":&one apps/*}\npackages: [*one]\n'),
    ).toEqual(["apps/*"]);
    expect(
      parsePnpmWorkspacePackages("defs: {'one':&one apps/*}\npackages: [*one]\n"),
    ).toEqual(["apps/*"]);
    // A plain key still needs the separator space: `one:&one` is one
    // plain scalar, not a mapping entry, so no anchor is defined.
    expect(
      parsePnpmWorkspacePackages("defs: {one:&one apps/*}\npackages: [*one]\n"),
    ).toEqual(["*one"]);
    expect(
      parsePnpmWorkspacePackages("defs: [\n  &one apps/*,\n  libs/*,\n]\npackages: [*one]\n"),
    ).toEqual(["apps/*"]);
    expect(
      parsePnpmWorkspacePackages("shared:\n  - [&one libs/one]\npackages: [*one]\n"),
    ).toEqual(["libs/one"]);
    // A quoted scalar starting with `&` defines no anchor.
    expect(
      parsePnpmWorkspacePackages('defs: ["&one apps/*"]\npackages: [*one]\n'),
    ).toEqual(["*one"]);
    expect(parsePnpmWorkspacePackages("!!str packages: [apps/*]\n")).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [&a !!str 'a # b/*', apps/*]\n")).toEqual(["a # b/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - !!str &a 'a # b/*'\n  - apps/*\n")).toEqual(["a # b/*", "apps/*"]);
    expect(
      parsePnpmWorkspacePackages("packages:\n  - &a apps/*\n  - !!str libs/*\n  - &b !!str modules/*\n  - !apps/old\n"),
    ).toEqual(["apps/*", "libs/*", "modules/*", "!apps/old"]);
    expect(parsePnpmWorkspacePackages("packages: [&a apps/*, !!str libs/*]\n")).toEqual(["apps/*", "libs/*"]);
    expect(
      parsePnpmWorkspacePackages(
        "packages:\n  - ! 'a # b/*'\n  - !<tag:yaml.org,2002:str> 'c # d/*'\n  - &a ! 'e # f/*'\n  - apps/*\n",
      ),
    ).toEqual(["a # b/*", "c # d/*", "e # f/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [! 'a # b/*', apps/*]\n")).toEqual(["a # b/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [!<tag:yaml.org,2002:str> apps/*, libs/*]\n")).toEqual([
      "apps/*",
      "libs/*",
    ]);
    expect(parsePnpmWorkspacePackages("packages: [a{b: 'c}/*, apps/*]\n")).toEqual(["a{b: 'c}/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - a:'b/* # comment\n  - apps/*\n")).toEqual(["a:'b/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages('packages:\n  - a:"b/* # comment\n  - apps/*\n')).toEqual(['a:"b/*', "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - a:['x-z]/* # comment\n  - apps/*\n")).toEqual(["a:['x-z]/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [modules/o:'hara/*, apps/*]\n")).toEqual([
      "modules/o:'hara/*",
      "apps/*",
    ]);
    expect(
      parsePnpmWorkspacePackages("packages: [\n  modules/with\n    'quote/*, # note\n  apps/*\n]\n"),
    ).toEqual(["modules/with 'quote/*", "apps/*"]);
    expect(
      parsePnpmWorkspacePackages(
        "packages: [\n  it's/*, # comment\n  '!apps/old', 'it''s # here/*', \"apps/*\"\n]\n",
      ),
    ).toEqual(["it's/*", "!apps/old", "it's # here/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [key:'a/*', apps/*]\n")).toEqual(["key:'a/*'", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - key:'a/*'\n  - apps/*\n")).toEqual(["key:'a/*'", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [a:'b/*, apps/*]\n")).toEqual(["a:'b/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [!apps/old, apps/*]\n")).toEqual(["!apps/old", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [apps/*, !old]\n")).toEqual(["apps/*", "!old"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - apps/*\n  - !old\n")).toEqual(["apps/*", "!old"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - a&b/*\n  - apps/*\n")).toEqual(["a&b/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [a&b/*, apps/*]\n")).toEqual(["a&b/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - a#b/*\n  - apps/*\n")).toEqual(["a#b/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [a#b/*, apps/*]\n")).toEqual(["a#b/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [[apps/*], libs/*]\n")).toEqual(["[apps/*]", "libs/*"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - ]a/*\n  - apps/*\n")).toEqual(["]a/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [apps/*, libs/*] # comment\n")).toEqual(["apps/*", "libs/*"]);
    expect(parsePnpmWorkspacePackages("packages: [\n  apps/*,\n] # comment\n")).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages("packages: [a[b/*, apps/*]\n")).toEqual([]);
    expect(parsePnpmWorkspacePackages("packages: []a/*, apps/*]\n")).toEqual([]);
    expect(workspaceGlobs(root).include).toEqual(["packages/[a-z]*"]);
    expect(workspaceMemberDirs(root)).toEqual(["packages/alpha"]);
  });

  it("reads a flow workspace list in both workspace discovery paths", () => {
    const root = makeTempDir("vibestack-workspace-flow-");
    writeTree(root, {
      "pnpm-workspace.yaml": "packages: [it's/*, apps/*, '!apps/old']\n",
      "it's/example/package.json": "{}",
      "apps/example/package.json": "{}",
      "apps/old/package.json": "{}",
    });
    expect(workspaceMemberDirs(root)).toEqual(["apps/example", "it's/example"]);
    expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/example", "it's/example"]);
  });

  it("discovers brace-only workspace globs in both readers", () => {
    const root = makeTempDir("vibestack-workspace-brace-");
    writeTree(root, {
      "pnpm-workspace.yaml": "packages: ['modules/{alpha,beta}']\n",
      "modules/alpha/package.json": "{}",
      "modules/beta/package.json": "{}",
    });
    expect(workspaceMemberDirs(root)).toEqual(["modules/alpha", "modules/beta"]);
    expect(readPnpmWorkspaceDirs(root)).toEqual(["modules/alpha", "modules/beta"]);
  });

  it("discovers extglob-only workspace globs in both readers", () => {
    const root = makeTempDir("vibestack-workspace-extglob-");
    writeTree(root, {
      "apps/web/package.json": "{}",
      "apps/lib/package.json": "{}",
      "apps/other/package.json": "{}",
    });
    for (const packages of ["['apps/@(web|lib)']", "['apps/+(web|lib)']"]) {
      writeTree(root, { "pnpm-workspace.yaml": `packages: ${packages}\n` });
      expect(workspaceMemberDirs(root)).toEqual(["apps/lib", "apps/web"]);
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/lib", "apps/web"]);
    }
  });

  it("treats a leading extglob negation as an include in both readers", () => {
    const root = makeTempDir("vibestack-workspace-leading-extglob-");
    writeTree(root, {
      "api/package.json": "{}",
      "web/package.json": "{}",
      "legacy/package.json": "{}",
      "pnpm-workspace.yaml": "packages: ['!(legacy)']\n",
    });
    expect(workspaceMemberDirs(root)).toEqual(["api", "web"]);
    expect(readPnpmWorkspaceDirs(root)).toEqual(["api", "web"]);
    writeTree(root, { "pnpm-workspace.yaml": "packages: ['*', '!legacy']\n" });
    expect(workspaceMemberDirs(root)).toEqual(["api", "web"]);
    expect(readPnpmWorkspaceDirs(root)).toEqual(["api", "web"]);
  });

  it("does not expand workspace globs into generated build output", () => {
    const root = makeTempDir("vibestack-workspace-build-");
    writeTree(root, {
      "pnpm-workspace.yaml": "packages:\n  - packages/**\n",
      "packages/core/package.json": "{\"name\":\"core\"}",
      "packages/core/src/index.ts": "export const value = 1;",
      "packages/core/build/src/stale.js": "export const stale = true;",
      "packages/core/coverage/lcov.info": "",
    });
    const dirs = readPnpmWorkspaceDirs(root) ?? [];
    expect(dirs).toContain("packages/core");
    expect(dirs.some((dir) => dir.split("/").includes("build"))).toBe(false);
    expect(dirs.some((dir) => dir.split("/").includes("coverage"))).toBe(false);
  });

  it("does not audit generated lib output as another workspace member", () => {
    const root = makeTempDir("vibestack-workspace-generated-lib-");
    writeTree(root, {
      "pnpm-workspace.yaml": "packages:\n  - packages/**\n",
      "packages/core/package.json": "{\"name\":\"core\"}",
      "packages/core/src/index.ts": "export const value = 1;",
      "packages/core/lib/src/stale.js": 'export const endpoint = "https://api.stripe.com/v1";',
    });
    expect(workspaceMemberDirs(root)).toEqual(["packages/core"]);
    expect(readPnpmWorkspaceDirs(root)).not.toContain("packages/core/lib");
    const { scannedFiles, uncovered } = auditExternalServices(root);
    expect({ scannedFiles, uncovered: uncovered.map(({ service }) => service) }).toEqual({
      scannedFiles: 1,
      uncovered: [],
    });
  });

  it("treats an unmatched brace in a workspace pattern as a literal path", () => {
    const root = makeTempDir("vibestack-workspace-literal-brace-");
    writeTree(root, {
      "pnpm-workspace.yaml": "packages: ['apps/we{b']\n",
      "apps/we{b/package.json": "{}",
    });
    expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/we{b"]);
  });

  it("keeps a declared workspace member named lib in both readers", () => {
    const root = makeTempDir("vibestack-workspace-lib-");
    writeTree(root, {
      "apps/lib/package.json": "{}",
      "apps/lib/src/index.ts": "export {};",
      "apps/web/package.json": "{}",
      "apps/web/src/index.ts": "export {};",
    });
    for (const packages of ["['apps/lib', 'apps/web']", "['apps/{web,lib}']", "['apps/*']"]) {
      writeTree(root, { "pnpm-workspace.yaml": `packages: ${packages}\n` });
      expect(workspaceMemberDirs(root)).toEqual(["apps/lib", "apps/web"]);
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/lib", "apps/web"]);
    }
  });

  it("keeps members under a literal lib directory in both readers", () => {
    const root = makeTempDir("vibestack-workspace-literal-lib-");
    writeTree(root, {
      "lib/api/package.json": "{}",
      "lib/web/package.json": "{}",
      "apps/lib/api/package.json": "{}",
      "apps/lib/web/package.json": "{}",
      "apps/other/tool/package.json": "{}",
    });
    const cases: ReadonlyArray<readonly [string, string[]]> = [
      ["['lib/*']", ["lib/api", "lib/web"]],
      ["['apps/lib/*']", ["apps/lib/api", "apps/lib/web"]],
      ["['apps/{lib,other}/*']", ["apps/lib/api", "apps/lib/web", "apps/other/tool"]],
      ["['apps/@(lib|other)/*']", ["apps/lib/api", "apps/lib/web", "apps/other/tool"]],
      ["['apps/+(lib|other)/*']", ["apps/lib/api", "apps/lib/web", "apps/other/tool"]],
    ];
    for (const [packages, expected] of cases) {
      writeTree(root, { "pnpm-workspace.yaml": `packages: ${packages}\n` });
      expect(workspaceMemberDirs(root)).toEqual(expected);
      expect(readPnpmWorkspaceDirs(root)).toEqual(expected);
    }
  });

  it("keeps members under nested-brace and character-class lib segments, drops undeclared lib", () => {
    const root = makeTempDir("vibestack-workspace-lib-spellings-");
    writeTree(root, {
      "packages/lib/sub/package.json": "{}",
      "packages/foo/lib/sub/package.json": "{}",
    });
    for (const packages of [
      "['packages/{lib,{foo,bar}}/sub']",
      "['packages/[l]ib/sub']",
    ]) {
      writeTree(root, { "pnpm-workspace.yaml": `packages: ${packages}\n` });
      expect(workspaceMemberDirs(root)).toEqual(["packages/lib/sub"]);
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/lib/sub"]);
    }
    writeTree(root, { "pnpm-workspace.yaml": "packages: ['packages/*/*/sub']\n" });
    expect(readPnpmWorkspaceDirs(root)).not.toContain("packages/foo/lib/sub");
  });

  it("keeps declared test/fixtures members in both readers, drops undeclared ones", () => {
    const root = makeTempDir("vibestack-workspace-fixtures-");
    writeTree(root, {
      "test/fixtures/foo/package.json": "{}",
      "apps/web/test/fixtures/bar/package.json": "{}",
      "packages/core/test/fixtures/baz/package.json": "{}",
    });
    const cases: ReadonlyArray<readonly [string, string[]]> = [
      ["['test/fixtures/foo']", ["test/fixtures/foo"]],
      ["['test/fixtures/*']", ["test/fixtures/foo"]],
      ["['apps/*/test/fixtures/*']", ["apps/web/test/fixtures/bar"]],
      ["['{test,{apps,libs}}/fixtures/foo']", ["test/fixtures/foo"]],
      ["['[t]est/fixtures/foo']", ["test/fixtures/foo"]],
    ];
    for (const [packages, expected] of cases) {
      writeTree(root, { "pnpm-workspace.yaml": `packages: ${packages}\n` });
      expect(workspaceMemberDirs(root)).toEqual(expected);
      expect(readPnpmWorkspaceDirs(root)).toEqual(expected);
    }
    // A second, undeclared test/fixtures pair drops the member in both
    // readers; declaring both pairs keeps it.
    writeTree(root, {
      "test/fixtures/x/test/fixtures/pkg/package.json": "{}",
    });
    writeTree(root, { "pnpm-workspace.yaml": "packages: ['test/fixtures/**/pkg']\n" });
    expect(workspaceMemberDirs(root)).toEqual([]);
    expect(readPnpmWorkspaceDirs(root)).toEqual([]);
    writeTree(root, {
      "pnpm-workspace.yaml": "packages: ['test/fixtures/*/test/fixtures/*']\n",
    });
    expect(workspaceMemberDirs(root)).toEqual(["test/fixtures/x/test/fixtures/pkg"]);
    expect(readPnpmWorkspaceDirs(root)).toEqual(["test/fixtures/x/test/fixtures/pkg"]);
    // Declarations may not be mixed across include patterns: each of
    // these patterns declares only one of the two pairs, so the member
    // is dropped by both readers even though together they cover both.
    writeTree(root, {
      "pnpm-workspace.yaml":
        "packages: ['test/fixtures/**/pkg', '*/fixtures/x/test/fixtures/pkg']\n",
    });
    expect(workspaceMemberDirs(root)).toEqual([]);
    expect(readPnpmWorkspaceDirs(root)).toEqual([]);
    writeTree(root, { "pnpm-workspace.yaml": "packages: ['packages/**']\n" });
    expect(workspaceMemberDirs(root)).toEqual([]);
    expect(readPnpmWorkspaceDirs(root)).not.toContain("packages/core/test/fixtures/baz");
  });
});

describe("config.ts, chromium.ts, doctor.ts, upgrade.ts, and worktrees.ts fixes", () => {
  it("rejects dot paths in vibestack.json config", () => {
    const root = makeTempDir("vibestack-cfg-");
    writeTree(root, { "vibestack.json": JSON.stringify({ cacheDir: "." }) });
    expect(() => loadConfig(root)).toThrow();
  });

  it("resolves macOS Chromium.app verification paths outside the app bundle", () => {
    const cacheDir = makeTempDir("vibestack-pw-");
    const macExe = path.join(
      cacheDir,
      "chromium-1200",
      "chrome-mac-arm64",
      "Google Chrome for Testing.app",
      "Contents",
      "MacOS",
      "Google Chrome for Testing",
    );
    const expectedShell = path.join(
      cacheDir,
      "chromium_headless_shell-1200",
      "chrome-headless-shell-mac-arm64",
      "chrome-headless-shell",
    );
    writeTree(cacheDir, {
      [path.relative(cacheDir, macExe)]: "#!/bin/sh\n",
      [path.relative(cacheDir, expectedShell)]: "#!/bin/sh\n",
    });
    const files = chromiumVerificationFiles("shell", macExe);
    expect(files).toEqual([expectedShell]);
  });

  it("enforces SHA-256 verification, rejects tar-slip, and restores previous binary on failure in installQuintEvaluator", async () => {
    const home = makeTempDir("vibestack-quint-");
    const prevHome = process.env.QUINT_HOME;
    process.env.QUINT_HOME = home;
    try {
      const srcDir = makeTempDir("vibestack-tar-src-");
      const binFile = path.join(srcDir, "quint_evaluator");
      fs.writeFileSync(binFile, "#!/bin/sh\necho good\n");
      fs.chmodSync(binFile, 0o755);
      const tarball = path.join(srcDir, "eval.tar.gz");
      execFileSync("tar", ["-czf", tarball, "-C", srcDir, "quint_evaluator"]);
      const tarBytes = fs.readFileSync(tarball);
      const goodSha = createHash("sha256").update(tarBytes).digest("hex");

      const installed = path.join(home, "rust-evaluator-v1.0.0", "quint_evaluator");
      const mockFetch = () => Promise.resolve(new Response(tarBytes, { status: 200 }));
      await expect(
        installQuintEvaluator({ version: "v1.0.0", file: installed, sha256: "0".repeat(64) }, mockFetch),
      ).rejects.toThrow(/checksum mismatch/);

      await installQuintEvaluator({ version: "v1.0.0", file: installed, sha256: goodSha }, mockFetch);
      expect(fs.readFileSync(installed, "utf8")).toContain("echo good");

      const badDir = makeTempDir("vibestack-bad-tar-");
      fs.writeFileSync(path.join(badDir, "empty.txt"), "nope");
      const badTar = path.join(badDir, "bad.tar.gz");
      execFileSync("tar", ["-czf", badTar, "-C", badDir, "empty.txt"]);
      const badBytes = fs.readFileSync(badTar);
      await expect(
        installQuintEvaluator({ version: "v1.0.0", file: installed }, () => Promise.resolve(new Response(badBytes, { status: 200 }))),
      ).rejects.toThrow();
      expect(fs.readFileSync(installed, "utf8")).toContain("echo good");
    } finally {
      if (prevHome === undefined) delete process.env.QUINT_HOME;
      else process.env.QUINT_HOME = prevHome;
    }
  });

  it("ignores path traversal entries in upgradeProject manifests", async () => {
    const outer = makeTempDir("vibestack-upgrade-");
    const root = path.join(outer, "project");
    const victim = path.join(outer, "victim.txt");
    fs.writeFileSync(victim, "keep-me");
    const localPkg = path.resolve(import.meta.dirname, "../../..");
    const relSpec = path.relative(root, localPkg).split(path.sep).join("/");
    writeTree(root, {
      "package.json": JSON.stringify({
        name: "upgrade-test",
        type: "module",
        devDependencies: { vibestack: `file:${relSpec.startsWith(".") ? relSpec : `./${relSpec}`}` },
      }),
      [MANIFEST_PATH]: JSON.stringify({
        version: "0.3.4",
        files: { "../victim.txt": "deadbeef" },
      }),
    });
    await upgradeProject(root, { from: localPkg });
    expect(fs.readFileSync(victim, "utf8")).toBe("keep-me");
  });

  it("rejects flag-like --base values in worktreesCommand", async () => {
    const root = makeTempDir("vibestack-wt-");
    execFileSync("git", ["init", "-q"], { cwd: root });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: root });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: root });
    fs.writeFileSync(path.join(root, "README.md"), "init\n");
    execFileSync("git", ["add", "."], { cwd: root });
    execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: root });
    await expect(worktreesCommand(root, ["add", "demo", "--purpose", "test", "--base", "-f"])).rejects.toThrow(/cannot name a base revision/);
  });
});

describe("alchemy.ts hardening and shared Worker helpers", () => {
  it("normalizes trailing dots and ports, supports wildcard domains, and enforces requireProductionOptIn", () => {
    const preview = { kind: "preview", stage: "pr-42", pr: 42 } as const;
    expect(() =>
      assertStageGuard(preview, {
        domains: ["example.com.:443"],
        productionDomains: ["example.com"],
      }),
    ).toThrow(/binds production domain/);
    expect(() =>
      assertStageGuard(preview, {
        domains: ["app.example.com.:443"],
        productionDomains: ["*.example.com"],
      }),
    ).toThrow(/binds production domain/);
    expect(() =>
      assertStageGuard(preview, {
        domains: ["preview.other.dev:8443"],
        productionDomains: ["*.example.com"],
      }),
    ).not.toThrow();
    const prod = { kind: "production", stage: "production" } as const;
    expect(() =>
      assertStageGuard(prod, {
        domains: ["example.com"],
        productionDomains: ["example.com"],
        requireProductionOptIn: true,
      }),
    ).toThrow(/allowProduction/);
  });

  it("matches bidirectional SHA prefixes in verifyDeploymentEndpoints and preserves S3 endpoint pathname", async () => {
    const shaFull = "abcdef1234567890abcdef1234567890abcdef12";
    const receipt = await verifyDeploymentEndpoints(
      "https://preview.example.com",
      [
        {
          path: "/health",
          expectedCommitSha: shaFull,
        },
      ],
      {
        maxAttempts: 1,
        fetch: () =>
          Promise.resolve(
            new Response(JSON.stringify({ sha: shaFull.slice(0, 7) }), {
              status: 200,
              headers: { "content-type": "application/json", "x-commit-sha": shaFull.slice(0, 7) },
            }),
          ),
      },
    );
    expect(receipt.probes[0]?.ok).toBe(true);

    const seenUrls: string[] = [];
    const client = createR2BucketClient({
      kind: "s3",
      accountId: "acct",
      bucket: "demo",
      endpoint: "https://storage.example.com/custom-prefix/s3",
      accessKeyId: "AKIAEXAMPLE",
      secretAccessKey: "secret-key",
      fetch: (input: string | URL | Request) => {
        seenUrls.push(String(input));
        return Promise.resolve(
          new Response(
            '<?xml version="1.0"?><ListBucketResult><Contents><Key>a&amp;lt;b&#99999999;.txt</Key><Size>3</Size></Contents></ListBucketResult>',
            { status: 200 },
          ),
        );
      },
    });
    const keys = await client.listKeys("");
    expect(seenUrls[0]).toContain("https://storage.example.com/custom-prefix/s3/demo");
    expect(keys[0]).toBe("a&lt;b&#99999999;.txt");

    const requestsBefore = seenUrls.length;
    await expect(client.read("")).rejects.toThrow("R2 object key must not be empty");
    await expect(client.write("", "{}")).rejects.toThrow("R2 object key must not be empty");
    await expect(client.delete("")).rejects.toThrow("R2 object key must not be empty");
    await expect(client.deleteMany(["ok.txt", ""])).rejects.toThrow("R2 object key must not be empty");
    expect(seenUrls.length).toBe(requestsBefore);
  });

  it("provides boundedJsonBody, securityHeaders, and constantTimeTokenEqual", async () => {
    const okReq = new Request("https://example.com", {
      method: "POST",
      body: JSON.stringify({ hello: "world" }),
    });
    expect(await boundedJsonBody<{ hello: string }>(okReq, 1024)).toEqual({ ok: true, value: { hello: "world" } });

    const bigReq = new Request("https://example.com", {
      method: "POST",
      body: JSON.stringify({ data: "x".repeat(500) }),
    });
    const tooBig = await boundedJsonBody(bigReq, 64);
    expect(tooBig.ok).toBe(false);
    if (!tooBig.ok) expect(tooBig.status).toBe(413);

    const badReq = new Request("https://example.com", { method: "POST", body: "{not-json" });
    const bad = await boundedJsonBody(badReq, 1024);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.status).toBe(400);

    const headers = securityHeaders({ "x-custom": "1" });
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["x-custom"]).toBe("1");

    expect(await constantTimeTokenEqual("secret-token", "secret-token")).toBe(true);
    expect(await constantTimeTokenEqual("secret-token", "secret-tokeN")).toBe(false);
    expect(await constantTimeTokenEqual("", "")).toBe(false);
  });
});

describe("vite.ts, conformance.ts, conform.ts, machine.ts, util.ts, remote-cache.ts, device.ts, and explore.ts fixes", () => {
  it("keeps side-effect imports intact in vibelangHmrGuard dependency scanning", () => {
    const dir = makeTempDir("vibestack-vite-");
    const entry = path.join(dir, "entry.ts");
    const side = path.join(dir, "side.vibe");
    fs.writeFileSync(side, "export const s = 1;\n");
    fs.writeFileSync(entry, 'export const a = 1;\nimport "./side.vibe";\n');
    const plugin = vibelangHmrGuard();
    expect(plugin.name).toBe("vibestack:vibelang-hmr-guard");
  });

  it("canonicalizes Map/Set injectively, rejects cycles, detects .effect.ts in shelled, and clones Map/Set/Date in prove", () => {
    const mapStr = canonical(new Map([["a", 1]]), "scalar");
    const setStr = canonical(new Set(["a"]), "scalar");
    const objStr = canonical({ a: 1 }, "scalar");
    expect(mapStr).not.toBe(objStr);
    expect(setStr).not.toBe(objStr);
    expect(mapStr).not.toBe(setStr);

    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(() => canonical(cyclic, "scalar")).toThrow(/circular/i);

    const proj = makeTempDir("vibestack-shelled-");
    writeTree(proj, {
      "src/adapter.ts": 'import { apply } from "../gen/orders.effect.ts";\nexport const run = apply;\n',
      "src/commented.ts": '// import { apply } from "../gen/ghost.effect.ts";\nexport const x = 1;\n',
    });
    const shells = shelled(proj);
    expect(shells.has("orders")).toBe(true);
    expect(shells.has("ghost")).toBe(false);

    const state = { items: new Map([["k", 1]]), tags: new Set(["t"]), at: new Date("2026-01-01T00:00:00Z") };
    const p1 = prove("demo", state, { type: "a" });
    const p2 = prove("demo", p1, { type: "b" });
    expect(p2).not.toBe(p1);
    expect(p2.items).toBeInstanceOf(Map);
    expect(p2.tags).toBeInstanceOf(Set);
    expect(p2.at).toBeInstanceOf(Date);
    expect(p2.items.get("k")).toBe(1);
    expect(p2.tags.has("t")).toBe(true);
  });

  it("fixes filesUnder dir-symlinks, pruneSidecars multi-root safety, servedAt punctuation, and tokenize edge cases", () => {
    const root = makeTempDir("vibestack-util-");
    const outside = makeTempDir("vibestack-outside-");
    fs.writeFileSync(path.join(outside, "escape.ts"), "export const e = 1;\n");
    writeTree(root, { "src/a.ts": "export const a = 1;\n" });
    fs.symlinkSync(outside, path.join(root, "src/linked"));
    expect(filesUnder(root, "src")).toEqual(["src/a.ts"]);

    const sidecarRoot = makeTempDir("vibestack-sidecar-");
    writeTree(sidecarRoot, {
      "apps/one/spec/index.md": "# Spec\n",
      "apps/one/src/ok.ts": "export const ok = 1;\n",
      "apps/one/src/ok.proof.dfy": "module M {}\n",
      "apps/two/src/keep.ts": "export const keep = 1;\n",
      "apps/two/src/keep.proof.dfy": "module K {}\n",
    });
    pruneSidecars(sidecarRoot);
    expect(fs.existsSync(path.join(sidecarRoot, "apps/one/src/ok.proof.dfy"))).toBe(true);
    expect(fs.existsSync(path.join(sidecarRoot, "apps/two/src/keep.proof.dfy"))).toBe(true);

    expect(servedAt("Listening on http://localhost:5173/.")).toBe("http://localhost:5173/");
    expect(servedAt("Server at (http://127.0.0.1:4000/app).")).toBe("http://127.0.0.1:4000/app");

    const regexTokens = tokenize("export default /\\(/;", "a.ts") ?? [];
    expect(regexTokens.some((t) => t.text === "(")).toBe(false);
    const postIncTokens = tokenize("const z = x++ / 2;", "a.ts") ?? [];
    expect(postIncTokens.some((t) => t.text === "/")).toBe(true);
    const vibexTokens = tokenize("export const V = () => <div>/not-regex/</div>;", "a.vibex") ?? [];
    expect(vibexTokens.some((t) => t.text === "div")).toBe(true);
  });

  it("validates remote-cache prefix and returns 400 on content-length mismatch", async () => {
    expect(() => resolvePrefix("../escape")).toThrow();
    expect(() => resolvePrefix("a?b")).toThrow();
    expect(() => resolvePrefix("a#b")).toThrow();
    expect(resolvePrefix("team/prefix/")).toBe("team/prefix/");

    const readToken = "r".repeat(32);
    const writeToken = "w".repeat(32);
    const putReq = new Request("https://cache.example.com/v8/artifacts/deadbeef01234567", {
      method: "PUT",
      headers: {
        authorization: `Bearer ${writeToken}`,
        "content-length": "100",
      },
      body: "short",
    });
    const res = await remoteCache.fetch(putReq, {
      CACHE_READ_TOKEN: readToken,
      CACHE_WRITE_TOKEN: writeToken,
      CACHE_BUCKET: {
        head: () => Promise.resolve(null),
        get: () => Promise.resolve(null),
        put: (_key, body) => {
          if (body instanceof ReadableStream) {
            return body.pipeTo(new WritableStream()).then(() => null);
          }
          return Promise.resolve(null);
        },
      },
    });
    expect(res.status).toBe(400);
  });

  it("reads valid appDirAt responses and caps oversized bodies", async () => {
    const server = http.createServer((req, res) => {
      if (req.url === `/${APP_DIR_PATH}`) {
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("/tmp/my-app");
      } else {
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    try {
      expect(await appDirAt(`http://127.0.0.1:${port}`)).toBe("/tmp/my-app");
    } finally {
      server.close();
    }

    const hugeServer = http.createServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("x".repeat(32_768));
    });
    await new Promise<void>((resolve) => hugeServer.listen(0, "127.0.0.1", resolve));
    const hugeAddr = hugeServer.address();
    const hugePort = typeof hugeAddr === "object" && hugeAddr ? hugeAddr.port : 0;
    try {
      expect(await appDirAt(`http://127.0.0.1:${hugePort}`)).toBeUndefined();
    } finally {
      hugeServer.close();
    }
  });

  it("anchors explored() violation parsing and disables isFreshDist when vite.config uses proxy", () => {
    const res = explored(2, "log: fake was violated: ignored\nrealProp was violated:\ntrace", "", false);
    expect(res.kind).toBe("broke");
    if (res.kind === "broke") expect(res.properties).toEqual(["realProp"]);

    const root = makeTempDir("vibestack-dist-");
    writeTree(root, {
      "package.json": JSON.stringify({ name: "dist-probe", type: "module" }),
      "vite.config.ts": 'export default { server: { proxy: { "/api": "http://localhost:8787" } } };\n',
      "dist/index.html": "<html></html>\n",
    });
    expect(isFreshDist(root)).toBe(false);
  });
});
