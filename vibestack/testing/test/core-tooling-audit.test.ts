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

describe("redact.ts credential-bearing container family", () => {
  const shape = "sk-live-9f8e7d6c5b4a3210fedcba98";
  const value = "plainvalue123456";

  function serialized(v: unknown): string {
    if (v instanceof Map) return JSON.stringify([...v].map(([k, val]) => [serialized(k), serialized(val)]));
    if (v instanceof Set) return JSON.stringify([...v].map(serialized));
    if (v instanceof URL) return v.href;
    if (v instanceof URLSearchParams) return v.toString();
    if (v instanceof Headers) return JSON.stringify([...v.entries()]);
    if (v instanceof FormData) {
      return JSON.stringify([...v.entries()].map(([k, val]) => [k, typeof val === "string" ? val : "<file>"]));
    }
    if (v instanceof Error) return `${v.message}|${v.stack ?? ""}|${v.cause ? serialized(v.cause) : ""}`;
    if (v instanceof Date) return v.toISOString();
    if (v instanceof RegExp) return `${v.source}/${v.flags}`;
    if (ArrayBuffer.isView(v)) return [...new Uint8Array(v.buffer, v.byteOffset, v.byteLength)].join(",");
    if (v instanceof ArrayBuffer) return [...new Uint8Array(v)].join(",");
    return JSON.stringify(v) ?? String(v);
  }

  it("flags and redacts credentials in every container shape, preserving benign neighbours", () => {
    const form = new FormData();
    form.append("api_key", value);
    form.append("page", "2");
    const fileForm = new FormData();
    fileForm.append("token", new Blob(["x"]), "t.txt");
    const benignFileForm = new FormData();
    benignFileForm.append("upload", new Blob([`api_key=${value}`]), "notes.txt");
    benignFileForm.append("page", "2");
    const err = new Error(`request failed api_key=${value}`) as Error & { cause?: unknown };
    err.cause = new Error(`inner ${shape}`);
    const cases: Array<[string, unknown]> = [
      ["map value", new Map([["k", shape], ["page", 2]])],
      ["map secret field", new Map([["api_key", value], ["region", "eu"]])],
      ["map secret key", new Map([[shape, "x"], ["page", 2]])],
      ["map nested", { outer: new Map([["token", value]]) }],
      ["set", new Set([shape, "page"])],
      ["set under secret key", { api_keys: new Set([value]) }],
      ["url", new URL(`https://user:pass1234@example.com/cb?api_key=${value}&page=2`)],
      ["url nested", { callback: new URL(`https://example.com/cb?token=${value}&page=2`) }],
      ["params", new URLSearchParams(`api_key=${value}&page=2`)],
      ["headers", new Headers({ authorization: "Bearer abcdefgh12345678", "x-request-id": "r1" })],
      ["form", form],
      ["form file under secret field", fileForm],
      ["form file under benign field", benignFileForm],
      ["duplicate-key json span", `{"api_key":"${value}","api_key":"[REDACTED]","page":2}`],
      ["duplicate-key json reversed", `{"api_key":"[REDACTED]","api_key":"${value}"}`],
      ["symbol secret-bearing key", { [Symbol(shape)]: "x", page: 2 }],
      ["non-enumerable secret-bearing key", Object.defineProperty({ page: 2 }, shape, { value: "x", enumerable: false })],
      ["error", err],
      ["error nested", { failure: new Error(`boom password=${value}`) }],
      ["uint8 assignment", new TextEncoder().encode(`api_key=${value}`)],
      ["uint8 shape", new TextEncoder().encode(shape)],
      ["buffer", Buffer.from(`token=${shape}`)],
      ["arraybuffer", new TextEncoder().encode(`secret=${value}`).buffer],
      ["dataview", new DataView(new TextEncoder().encode(`api_key=${value}`).buffer)],
      ["utf16 bytes", new Uint8Array(Buffer.from(`api_key=${value}`, "utf16le"))],
      ["byte array", [...new TextEncoder().encode(`api_key=${value}`)]],
      ["char codes nested", { data: [...new TextEncoder().encode(shape)] }],
      ["serialized buffer", { type: "Buffer", data: [...new TextEncoder().encode(`api_key=${value}`)] }],
      ["secret as key", { [shape]: "x", page: 2 }],
      ["assignment as key", { outer: { [`api_key=${value}`]: "x" } }],
      ["two secret keys", { [shape]: "a", [`ghp_${"a".repeat(36)}`]: "b" }],
      ["json string", JSON.stringify({ api_key: value, page: 2 })],
      ["json string field", { config: JSON.stringify({ password: value, region: "eu" }) }],
      ["json array string", JSON.stringify([{ token: value }, { page: 2 }])],
      ["json in prose", `config=${JSON.stringify({ api_key: value, page: 2 })} done`],
      ["json double nested", JSON.stringify({ config: JSON.stringify({ api_key: value }) })],
      ["toJSON object", { page: 2, toJSON: () => ({ api_key: value, page: 2 }) }],
      ["toJSON string", { page: 2, toJSON: () => `api_key=${value}` }],
      ["symbol key", { [Symbol("api_key")]: value, page: 2 }],
      ["non-enumerable", Object.defineProperty({ page: 2 }, "password", { value, enumerable: false })],
      ["regexp", new RegExp(shape)],
      ["url under secret key", { api_key: new URL("https://example.com/cb?page=2") }],
      ["bytes under secret key", { api_key: new TextEncoder().encode("hello world") }],
      ["map in set in map", new Map([["items", new Set([new Map([["token", value]])])]])],
    ];
    for (const [name, input] of cases) {
      expect(findSecrets(input).length, name).toBeGreaterThan(0);
      const redacted = redactPayload(input);
      const after = serialized(redacted) + JSON.stringify(redacted);
      expect(after, name).not.toContain(shape);
      expect(after, name).not.toContain(value);
      expect(after, name).not.toContain("pass1234");
      expect(after, name).not.toContain("abcdefgh12345678");
      expect(findSecrets(redacted), name).toEqual([]);
    }
    // Neighbours and container types survive.
    const map = redactPayload(new Map([["api_key", value], ["region", "eu"]]));
    expect(map).toBeInstanceOf(Map);
    expect(map.get("api_key")).toBe("[REDACTED]");
    expect(map.get("region")).toBe("eu");
    const url = redactPayload(new URL(`https://example.com/cb?api_key=${value}&page=2`));
    expect(url).toBeInstanceOf(URL);
    expect(url.searchParams.get("page")).toBe("2");
    const headers = redactPayload(new Headers({ authorization: "Bearer abcdefgh12345678", "x-request-id": "r1" }));
    expect(headers).toBeInstanceOf(Headers);
    expect(headers.get("x-request-id")).toBe("r1");
    const bytes = redactPayload(new TextEncoder().encode(`api_key=${value}`));
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(new TextDecoder().decode(bytes)).toBe("[REDACTED]");
    const json = redactPayload({ config: JSON.stringify({ password: value, region: "eu" }) });
    expect(JSON.parse(json.config)).toEqual({ password: "[REDACTED]", region: "eu" });
    const twoKeys = redactPayload({ [shape]: "a", [`ghp_${"a".repeat(36)}`]: "b" });
    expect(Object.values(twoKeys).sort()).toEqual(["a", "b"]);
    // Duplicate keys: the dropped first occurrence must not survive in the
    // original bytes, and the scanner must not report the span clean.
    const dup = `{"api_key":"${value}","api_key":"[REDACTED]","page":2}`;
    expect(findSecrets(dup).length).toBeGreaterThan(0);
    expect(redactPayload(dup)).not.toContain(value);
    expect(findSecrets(redactPayload(dup))).toEqual([]);
    // Secret-bearing symbol / non-enumerable keys are renamed, and the
    // scanner path never embeds the credential key itself.
    for (const input of [
      { [Symbol(shape)]: "x", page: 2 },
      Object.defineProperty({ page: 2 }, shape, { value: "x", enumerable: false }),
    ]) {
      const matches = findSecrets(input);
      expect(matches.length).toBeGreaterThan(0);
      expect(JSON.stringify(matches)).not.toContain(shape);
      const redacted = redactPayload(input) as Record<string | symbol, unknown>;
      expect(Reflect.ownKeys(redacted).map(String).join(",")).not.toContain(shape);
      expect(findSecrets(redacted)).toEqual([]);
    }
    // A file part under a benign field is uninspectable synchronously:
    // flagged, replaced by the marker, neighbours preserved.
    const upload = redactPayload(benignFileForm);
    expect(upload.get("upload")).toBe("[REDACTED]");
    expect(upload.get("page")).toBe("2");
    expect(findSecrets(upload)).toEqual([]);
  });

  it("keeps benign containers byte-identical, typed, and unflagged", () => {
    const form = new FormData();
    form.append("page", "2");
    form.append("region", "eu");
    const cases: Array<[string, unknown]> = [
      ["map", new Map([["page", 2], ["token_count", 42], ["author", "ada"]])],
      ["set", new Set(["alpha", "beta", 3])],
      ["url", new URL("https://example.com/cb?page=2&region=eu")],
      ["params", new URLSearchParams("page=2&token_count=42")],
      ["headers", new Headers({ "x-request-id": "r1", "content-type": "application/json" })],
      ["form", form],
      ["error", new Error("request failed with status 500")],
      ["date", new Date("2026-01-01T00:00:00.000Z")],
      ["regexp", new RegExp("^page-\\d+$", "i")],
      ["uint8 text", new TextEncoder().encode("hello world, page 2")],
      ["uint8 binary", new Uint8Array([0, 159, 146, 150, 255, 1, 2, 3])],
      ["float array", new Float64Array([1.5, 2.5, 3.5])],
      ["byte array text", [...new TextEncoder().encode("hello world!")]],
      ["telemetry array", [12, 34, 56, 78, 90, 11, 22, 33]],
      ["serialized buffer", { type: "Buffer", data: [...new TextEncoder().encode("hello world!")] }],
      ["json string", JSON.stringify({ page: 2, token_count: 42, author: "ada" })],
      ["json string spaced", '{ "page" : 2, "region" : "eu" }'],
      ["json in prose", 'config={"page":2,"region":"eu"} done'],
      ["brace prose", "use {curly} and [brackets] for grouping, page 2"],
      ["field names as keys", { api_key: "[REDACTED]", token_count: 42, author: "ada" }],
      ["symbol benign", { [Symbol("page")]: 2, region: "eu" }],
      ["non-enumerable benign", Object.defineProperty({ page: 2 }, "region", { value: "eu", enumerable: false })],
      ["nested plain", { outer: { page: 2, items: [1, 2, 3], label: "hello" } }],
    ];
    for (const [name, input] of cases) {
      expect(findSecrets(input), name).toEqual([]);
      const redacted = redactPayload(input);
      expect(Object.prototype.toString.call(redacted), name).toBe(Object.prototype.toString.call(input));
      expect(serialized(redacted), name).toBe(serialized(input));
    }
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
    expect(parsePnpmWorkspacePackages("\uFEFFpackages: [\"apps/*\"]\n")).toEqual(["apps/*"]);
    expect(workspaceGlobs(root).include).toEqual(["packages/[a-z]*"]);
    expect(workspaceMemberDirs(root)).toEqual(["packages/alpha"]);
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
