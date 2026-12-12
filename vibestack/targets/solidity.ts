import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type * as TS from "typescript";
import { entry, recall, store } from "../cache.ts";
import { cacheDirectory } from "../config.ts";
import { emitSolidityOwner, toSolidityCamel, toSolidityPascal } from "../gen/solidity.ts";
import type { Json } from "../gen/types.ts";
import { policyLintStageFailure } from "../lint-polyglot.ts";
import { exec } from "../run.ts";
import type { Step } from "../simulate.ts";
import type { TestProfile } from "../testing/profile.ts";
import { digest, fileDigestIfExists, tsApi } from "../util.ts";
import {
  collectOwnerFiles,
  computeOwnerFingerprint,
  findBinaryIn,
  isFormatSkipped,
  probeToolVersion,
} from "./shared.ts";
import { collectTargetFastStamps } from "./stamps.ts";
import type {
  ModuleIR,
  ReplayRequest,
  StageOutcome,
  TargetBackend,
  TargetFingerprint,
  TestRequest,
  TypecheckRequest,
  VerifyRequest,
} from "./types.ts";

const SOLIDITY_EXTENSIONS = [".sol"] as const;
const SOLIDITY_MANIFESTS = ["foundry.toml", "remappings.txt"] as const;
const SOLIDITY_LOCKFILES = [".gitmodules"] as const;
const SOLIDITY_IGNORE_DIRS = ["out", "cache", "broadcast", "lib"] as const;
const SKIP_DIRS = new Set(["out", "cache", "broadcast", "lib", ".git", "node_modules", ".spec-cache", ".turbo"]);

export interface ForgeTestSummary {
  readonly passed: number;
  readonly failed: number;
  readonly skipped: number;
  readonly failures: readonly string[];
}

export interface HalmosResult {
  readonly ok: boolean;
  readonly passed: number;
  readonly failed: number;
  readonly counterexamples: readonly { readonly test: string; readonly detail: string }[];
}

export interface WagmiSyncResult {
  readonly checked: boolean;
  readonly ok: boolean;
  readonly message?: string;
}

export interface SolidityAuditFinding {
  readonly severity: string;
  readonly check: string;
  readonly description: string;
}

export interface SolidityAuditResult {
  readonly ok: boolean;
  readonly tool: "slither" | "aderyn";
  readonly findings: readonly SolidityAuditFinding[];
}

export interface NormalizedSolidityStep {
  readonly traceIndex: number;
  readonly stepIndex: number;
  readonly hasEvent: boolean;
  readonly eventType: string;
  readonly sender: string;
  readonly state: Record<string, unknown>;
}

const findBinary = findBinaryIn;

function foundryExtraDirs(): string[] {
  return [
    path.join(os.homedir(), ".foundry", "bin"),
    path.join(os.homedir(), ".cargo", "bin"),
    path.join(os.homedir(), ".local", "bin"),
    "/opt/miniconda3/bin",
  ];
}

const isSolidityFile = (name: string): boolean =>
  name.endsWith(".sol") || name === "foundry.toml" || name === "remappings.txt" || name === ".gitmodules";

function collectSolidityFiles(dir: string): string[] {
  return collectOwnerFiles(dir, SKIP_DIRS, isSolidityFile);
}

function solidityFastStamps(root: string, ownerDir: string, clock?: { maxCtimeMs: number }): readonly [string, string][] {
  return collectTargetFastStamps("solidity", ownerDir, root, clock);
}

function solidityInputFingerprint(ownerDir: string, kind: "types" | "tests" | "driver", mode: TestProfile): string | undefined {
  return computeOwnerFingerprint(ownerDir, collectSolidityFiles(ownerDir), "solidity-v1", kind, mode);
}

function toolVersion(name: string, args: string[], cwd: string): Promise<string | undefined> {
  return probeToolVersion(findBinary(name, foundryExtraDirs()), args, cwd);
}

async function fingerprintSolidity(ownerDir: string): Promise<TargetFingerprint> {
  const cwd = fs.existsSync(ownerDir) ? ownerDir : process.cwd();
  const [forgeVer, halmosVer, kontrolVer, slitherVer, aderynVer] = await Promise.all([
    toolVersion("forge", ["--version"], cwd),
    toolVersion("halmos", ["--version"], cwd),
    toolVersion("kontrol", ["--version"], cwd),
    toolVersion("slither", ["--version"], cwd),
    toolVersion("aderyn", ["--version"], cwd),
  ]);
  const extra: Record<string, string> = {};
  if (halmosVer) extra.halmos = halmosVer;
  if (kontrolVer) extra.kontrol = kontrolVer;
  if (slitherVer) extra.slither = slitherVer;
  if (aderynVer) extra.aderyn = aderynVer;
  for (const manifest of ["foundry.toml", "remappings.txt", ".gitmodules"]) {
    const full = path.join(ownerDir, manifest);
    if (fs.existsSync(full)) extra[manifest] = fileDigestIfExists(full);
  }
  return {
    id: "solidity",
    version: forgeVer ?? "unknown",
    extra,
  };
}

function findWagmiConfigs(root: string): string[] {
  const found: string[] = [];
  const names = ["wagmi.config.ts", "wagmi.config.js", "wagmi.config.mjs"];
  const scanDir = (dir: string, depth: number) => {
    if (!fs.existsSync(dir) || depth > 2) return;
    for (const name of names) {
      const candidate = path.join(dir, name);
      if (fs.existsSync(candidate)) found.push(candidate);
    }
    if (depth === 2) return;
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!item.isDirectory() || SKIP_DIRS.has(item.name) || item.name.startsWith(".")) continue;
      scanDir(path.join(dir, item.name), depth + 1);
    }
  };
  scanDir(root, 0);
  return found;
}

function canonicalizeAbiParam(param: Record<string, unknown>): string {
  const base = String(param.type ?? "");
  const core = Array.isArray(param.components) && param.components.length > 0
    ? `${base}(${param.components
      .filter((c): c is Record<string, unknown> => typeof c === "object" && c !== null)
      .map(canonicalizeAbiParam)
      .join(",")})`
    : base;
  // `indexed` decides whether an event argument is a topic, and the name is part of the
  // generated call shape; `internalType` is source-dependent (forge writes it, other ABI
  // sources omit it), so it is not part of an entry's identity.
  const indexed = param.indexed === true ? " indexed" : "";
  const name = typeof param.name === "string" && param.name ? ` ${param.name}` : "";
  return `${core}${indexed}${name}`;
}

/** An entry's mutability, reading the legacy `constant`/`payable` booleans as the `stateMutability` they spell. */
function abiMutability(item: Record<string, unknown>): string | undefined {
  if (typeof item.stateMutability === "string" && item.stateMutability) return item.stateMutability;
  if (item.payable === true) return "payable";
  if (item.constant === true) return "view";
  return undefined;
}

function canonicalizeAbiEntries(abi: unknown): { key: string; entry: Record<string, unknown> }[] {
  if (!Array.isArray(abi)) return [];
  return abi
    .filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null)
    .map((item) => {
      const type = String(item.type ?? "");
      const name = String(item.name ?? "");
      const inputs = Array.isArray(item.inputs)
        ? item.inputs
          .filter((inp): inp is Record<string, unknown> => typeof inp === "object" && inp !== null)
          .map(canonicalizeAbiParam)
        : [];
      const outputs = Array.isArray(item.outputs)
        ? item.outputs
          .filter((out): out is Record<string, unknown> => typeof out === "object" && out !== null)
          .map(canonicalizeAbiParam)
        : [];
      const mutability = abiMutability(item);
      const anonymous = item.anonymous === true;
      const key = `${type}:${name}(${inputs.join(",")})${outputs.length ? `->(${outputs.join(",")})` : ""}`
        + `${mutability ? ` ${mutability}` : ""}${anonymous ? " anonymous" : ""}`;
      return {
        key,
        entry: {
          type,
          name,
          inputs,
          ...(outputs.length ? { outputs } : {}),
          ...(mutability ? { stateMutability: mutability } : {}),
          ...(anonymous ? { anonymous: true } : {}),
        },
      };
    })
    .sort((a, b) => a.key.localeCompare(b.key));
}

function canonicalizeAbi(abi: unknown): string {
  return JSON.stringify(canonicalizeAbiEntries(abi).map((e) => e.entry));
}

function tsExprToValue(ts: typeof TS, node: TS.Expression): unknown {
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) {
    return tsExprToValue(ts, node.expression);
  }
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isArrayLiteralExpression(node)) {
    return node.elements.map((el) => (ts.isExpression(el) ? tsExprToValue(ts, el) : undefined));
  }
  if (ts.isObjectLiteralExpression(node)) {
    const out: Record<string, unknown> = {};
    for (const prop of node.properties) {
      if (!ts.isPropertyAssignment(prop)) continue;
      let key: string | undefined;
      if (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name) || ts.isNumericLiteral(prop.name)) {
        key = prop.name.text;
      }
      if (key !== undefined) out[key] = tsExprToValue(ts, prop.initializer);
    }
    return out;
  }
  return undefined;
}

function extractAbisFromTs(source: string): unknown[][] {
  const ts = tsApi();
  const sf = ts.createSourceFile("wagmi.ts", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const found: unknown[][] = [];
  const visit = (node: TS.Node) => {
    if (ts.isVariableDeclaration(node) && node.initializer) {
      const val = tsExprToValue(ts, node.initializer);
      if (Array.isArray(val) && val.some((item) => typeof item === "object" && item !== null && "type" in item)) {
        found.push(val);
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

export function checkWagmiAbiSync(root: string, ownerDir: string): WagmiSyncResult {
  const configs = findWagmiConfigs(root);
  if (!configs.length) return { checked: false, ok: true };

  const outDir = path.join(ownerDir, "out");
  if (!fs.existsSync(outDir)) return { checked: false, ok: true };

  const abiFiles: { name: string; abi: unknown[] }[] = [];
  const walkOut = (dir: string) => {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, item.name);
      if (item.isDirectory()) {
        walkOut(full);
      } else if (item.isFile() && item.name.endsWith(".abi.json")) {
        try {
          const parsed = JSON.parse(fs.readFileSync(full, "utf8")) as unknown;
          if (Array.isArray(parsed)) {
            abiFiles.push({ name: item.name.replace(/\.abi\.json$/, ""), abi: parsed });
          }
        } catch {
          continue;
        }
      }
    }
  };
  walkOut(outDir);
  if (!abiFiles.length) return { checked: false, ok: true };

  for (const configFile of configs) {
    const configDir = path.dirname(configFile);
    const configText = fs.readFileSync(configFile, "utf8");
    const outMatch = configText.match(/out\s*:\s*["'`]([^"'`]+)["'`]/);
    const outRel = outMatch?.[1] ?? "src/gen/wagmi.ts";
    const wagmiOut = path.resolve(configDir, outRel);
    if (!fs.existsSync(wagmiOut)) {
      return {
        checked: true,
        ok: false,
        message: `wagmi ABI output ${path.relative(root, wagmiOut)} is missing; run \`pnpm exec wagmi generate\``,
      };
    }
    const generatedText = fs.readFileSync(wagmiOut, "utf8");
    const extractedAbis = extractAbisFromTs(generatedText);
    const canonicalGeneratedAbis = new Set(extractedAbis.map((arr) => canonicalizeAbi(arr)));
    const allGeneratedKeys = new Set(extractedAbis.flatMap((arr) => canonicalizeAbiEntries(arr).map((e) => e.key)));

    for (const artifact of abiFiles) {
      const expectedCanon = canonicalizeAbi(artifact.abi);
      if (!expectedCanon || expectedCanon === "[]") continue;
      if (canonicalGeneratedAbis.has(expectedCanon)) continue;
      const expectedEntries = canonicalizeAbiEntries(artifact.abi);
      const missingEntry = expectedEntries.find((e) => !allGeneratedKeys.has(e.key));
      return {
        checked: true,
        ok: false,
        message: missingEntry
          ? `wagmi ABI output ${path.relative(root, wagmiOut)} is out of sync with ${artifact.name} (missing or mismatched ${missingEntry.key}); run \`pnpm exec wagmi generate\``
          : `wagmi ABI output ${path.relative(root, wagmiOut)} is out of sync with ${artifact.name} (canonical ABI mismatch); run \`pnpm exec wagmi generate\``,
      };
    }
  }

  return { checked: true, ok: true };
}

export function parseForgeTestJson(stdout: string): ForgeTestSummary {
  const lines = stdout.trim().split("\n").reverse();
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) continue;
    try {
      const parsed = JSON.parse(trimmed) as Record<string, { test_results?: Record<string, { status?: string; reason?: string | null }> }>;
      let passed = 0;
      let failed = 0;
      let skipped = 0;
      const failures: string[] = [];
      for (const [suite, body] of Object.entries(parsed)) {
        const results = body?.test_results;
        if (!results || typeof results !== "object") continue;
        for (const [testName, res] of Object.entries(results)) {
          const status = String(res?.status ?? "").toLowerCase();
          if (status === "success") {
            passed++;
          } else if (status === "skipped") {
            skipped++;
          } else {
            failed++;
            failures.push(`${suite}::${testName}${res?.reason ? ` (${res.reason})` : ""}`);
          }
        }
      }
      return { passed, failed, skipped, failures };
    } catch {
      continue;
    }
  }
  return { passed: 0, failed: 0, skipped: 0, failures: [] };
}

export function parseHalmosOutput(output: string): HalmosResult {
  let passed = 0;
  let failed = 0;
  const counterexamples: { test: string; detail: string }[] = [];
  const lines = output.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/\[PASS\]/.test(line)) {
      passed++;
    } else if (/\[FAIL\]/.test(line)) {
      failed++;
      const testMatch = line.match(/\[FAIL\]\s+([^\s(]+)/);
      const test = testMatch?.[1] ?? "check";
      const detailLines = [line.trim()];
      while (i + 1 < lines.length && /^\s+(?:Counterexample|p_|├|└|│)/.test(lines[i + 1])) {
        i++;
        detailLines.push(lines[i].trim());
      }
      counterexamples.push({ test, detail: detailLines.join("\n") });
    }
  }
  return { ok: failed === 0, passed, failed, counterexamples };
}

function hasHalmosTests(ownerDir: string): boolean {
  const testDir = path.join(ownerDir, "test");
  if (!fs.existsSync(testDir)) return false;
  const files = collectSolidityFiles(testDir);
  return files.some((file) => {
    if (file.endsWith(".halmos.t.sol")) return true;
    try {
      return /\bfunction\s+check_[A-Za-z0-9_]+\s*\(/.test(fs.readFileSync(file, "utf8"));
    } catch {
      return false;
    }
  });
}

async function prepareFoundryStage(
  ownerDir: string,
  kind: "types" | "tests",
  mode: TestProfile,
): Promise<{ forgeExe: string; fp: TargetFingerprint; inputs: string | undefined } | StageOutcome | undefined> {
  if (!fs.existsSync(path.join(ownerDir, "foundry.toml"))) return undefined;
  const forgeExe = findBinary("forge", foundryExtraDirs());
  if (!forgeExe) {
    return {
      ok: false,
      summary: "forge is not installed",
      detail: "Install Foundry (https://book.getfoundry.sh) and ensure `forge` is on PATH.",
      cacheable: false,
    };
  }
  return {
    forgeExe,
    fp: await fingerprintSolidity(ownerDir),
    inputs: solidityInputFingerprint(ownerDir, kind, mode),
  };
}

function collectUserSolidityFiles(ownerDir: string): string[] {
  return collectSolidityFiles(ownerDir)
    .filter((abs) => abs.endsWith(".sol"))
    .map((abs) => path.relative(ownerDir, abs).replaceAll(path.sep, "/"))
    .filter((rel) => !/^(?:(?:src|test)\/)?gen\//.test(rel));
}

async function typecheckSolidityOwner(req: TypecheckRequest): Promise<StageOutcome | undefined> {
  const prep = await prepareFoundryStage(req.ownerDir, "types", "normal");
  if (!prep || "ok" in prep) return prep;
  const { forgeExe, fp, inputs } = prep;
  const skipFormat = isFormatSkipped(req.owner.stages);
  const kept = inputs
    ? await entry(req.root, "types", req.dirPrefix, {
      format: "solidity-types-v3",
      fp: JSON.stringify(fp),
      inputs,
      skipFormat: String(skipFormat),
    })
    : undefined;
  if (kept && recall<boolean>(req.memory, kept)) {
    const wagmi = checkWagmiAbiSync(req.root, req.ownerDir);
    if (!wagmi.ok) {
      return {
        ok: false,
        summary: "wagmi ABI output is out of sync with Foundry artifacts",
        detail: wagmi.message ?? "Run `pnpm exec wagmi generate`.",
        cacheable: false,
      };
    }
    return {
      ok: true,
      summary: "Solidity contracts pass policy lint and forge build",
      detail: "",
      cacheable: true,
    };
  }

  const userSolFiles = !skipFormat ? collectUserSolidityFiles(req.ownerDir) : [];
  const [policyFailure, fmtRes, built] = await Promise.all([
    policyLintStageFailure(req.ownerDir, "solidity"),
    userSolFiles.length
      ? exec(forgeExe, ["fmt", "--check", ...userSolFiles], req.ownerDir, process.env, undefined, req.memory.actionSignal)
      : Promise.resolve(undefined),
    exec(
      forgeExe,
      ["build", "--deny-warnings", "--sizes", "--extra-output-files", "abi"],
      req.ownerDir,
      process.env,
      undefined,
      req.memory.actionSignal,
    ),
  ]);

  if (policyFailure) return policyFailure;

  if (fmtRes && (fmtRes.status !== 0 || fmtRes.stopped)) {
    const fmtOut = `${fmtRes.stdout}\n${fmtRes.stderr}`.trim();
    return {
      ok: false,
      summary: "Solidity contracts failed forge fmt --check",
      detail: fmtRes.stopped ? `${fmtRes.stopped}\n${fmtOut}`.trim() : fmtOut,
      cacheable: false,
    };
  }

  const output = `${built.stdout}\n${built.stderr}`.trim();
  if (built.status !== 0 || built.stopped) {
    return {
      ok: false,
      summary: "Solidity contracts failed forge build",
      detail: built.stopped ? `${built.stopped}\n${output}`.trim() : output,
      cacheable: false,
    };
  }

  const wagmi = checkWagmiAbiSync(req.root, req.ownerDir);
  if (!wagmi.ok) {
    return {
      ok: false,
      summary: "wagmi ABI output is out of sync with Foundry artifacts",
      detail: wagmi.message ?? "Run `pnpm exec wagmi generate`.",
      cacheable: false,
    };
  }

  if (kept) store(req.memory, kept, true);
  return {
    ok: true,
    summary: "Solidity contracts pass policy lint and forge build",
    detail: "",
    cacheable: true,
  };
}

const SOL_INT_BOUNDS: Readonly<Record<string, readonly [bigint, bigint]>> = {
  U8: [0n, (1n << 8n) - 1n],
  I8: [-(1n << 7n), (1n << 7n) - 1n],
  U16: [0n, (1n << 16n) - 1n],
  I16: [-(1n << 15n), (1n << 15n) - 1n],
  U32: [0n, (1n << 32n) - 1n],
  I32: [-(1n << 31n), (1n << 31n) - 1n],
  U64: [0n, (1n << 64n) - 1n],
  I64: [-(1n << 63n), (1n << 63n) - 1n],
  U128: [0n, (1n << 128n) - 1n],
  I128: [-(1n << 127n), (1n << 127n) - 1n],
  U256: [0n, (1n << 256n) - 1n],
  I256: [-(1n << 255n), (1n << 255n) - 1n],
};

function resolveSolBoundKey(ir: ModuleIR, t: Json): string | undefined {
  if (!t || typeof t !== "object") return undefined;
  if (t.kind === "const") {
    const def = ir.typedefs.find((d) => d.name === t.name || d.base === t.name);
    const label = (def?.base ?? String(t.name)).split("::").pop();
    if (label && SOL_INT_BOUNDS[label]) return label;
    if (def) return resolveSolBoundKey(ir, def.type);
  }
  const nk = ir.types.numericKind(t);
  return nk && SOL_INT_BOUNDS[nk] ? nk : undefined;
}

function resolveSolSpecial(ir: ModuleIR, t: Json): "Address" | "Bytes32" | "Bytes" | undefined {
  if (!t || typeof t !== "object" || t.kind !== "const") return undefined;
  const def = ir.typedefs.find((d) => d.name === t.name || d.base === t.name);
  const label = (def?.base ?? String(t.name)).split("::").pop();
  if (label === "Address" || label === "Bytes32" || label === "Bytes") return label;
  return def ? resolveSolSpecial(ir, def.type) : undefined;
}

function toDeterministicAddress(raw: unknown): string {
  const s = String(raw ?? "");
  if (/^0x[0-9a-fA-F]{40}$/.test(s)) return s;
  const hex = createHash("sha256").update(s).digest("hex").slice(0, 40);
  return `0x${hex}`;
}

function toDeterministicBytes32(raw: unknown): string {
  const s = typeof raw === "object" && raw !== null && "digest" in raw
    ? String((raw as { digest?: unknown }).digest ?? "")
    : String(raw ?? "");
  if (/^0x[0-9a-fA-F]{64}$/.test(s)) return s;
  const hex = createHash("sha256").update(s).digest("hex");
  return `0x${hex}`;
}

function toHexBytes(raw: unknown): string {
  if (Array.isArray(raw)) {
    const buf = Buffer.from(raw.map((n) => Number(n) & 0xff));
    return `0x${buf.toString("hex")}`;
  }
  const s = String(raw ?? "");
  if (/^0x[0-9a-fA-F]*$/.test(s) && s.length % 2 === 0) return s;
  return `0x${Buffer.from(s, "utf8").toString("hex")}`;
}

function parseExactBigInt(raw: unknown, where: string): bigint {
  if (typeof raw === "bigint") return raw;
  if (typeof raw === "number") {
    if (!Number.isInteger(raw)) throw new Error(`${where}: non-integer numeric value ${raw}`);
    return BigInt(raw);
  }
  if (typeof raw === "string" && /^-?\d+$/.test(raw.trim())) {
    return BigInt(raw.trim());
  }
  throw new Error(`${where}: invalid integer value ${JSON.stringify(raw)}`);
}

function toJsonIntValue(val: bigint): number | string {
  return val >= BigInt(Number.MIN_SAFE_INTEGER) && val <= BigInt(Number.MAX_SAFE_INTEGER)
    ? Number(val)
    : val.toString();
}

function extractMapEntries(raw: unknown): [unknown, unknown][] {
  if (raw instanceof Map) return [...raw.entries()];
  if (Array.isArray(raw)) {
    return raw.map((item) => {
      if (Array.isArray(item) && item.length >= 2) return [item[0], item[1]];
      if (item && typeof item === "object" && "key" in item && "value" in item) {
        return [(item as { key: unknown }).key, (item as { value: unknown }).value];
      }
      return [undefined, undefined];
    });
  }
  if (raw && typeof raw === "object") {
    return Object.entries(raw as Record<string, unknown>);
  }
  return [];
}

function normalizeSolidityValue(ir: ModuleIR, t0: Json, raw: unknown, where: string): unknown {
  const boundKey = resolveSolBoundKey(ir, t0);
  if (boundKey) {
    const [min, max] = SOL_INT_BOUNDS[boundKey]!;
    const bi = parseExactBigInt(raw, where);
    if (bi < min || bi > max) {
      throw new Error(`${where}: ${boundKey} value ${bi} out of bounds [${min}, ${max}]`);
    }
    return toJsonIntValue(bi);
  }
  const special = resolveSolSpecial(ir, t0);
  if (special === "Address") return toDeterministicAddress(raw);
  if (special === "Bytes32") return toDeterministicBytes32(raw);
  if (special === "Bytes") return toHexBytes(raw);

  const resolved = ir.types.resolve(t0);
  if (resolved.kind === "bool") return Boolean(raw);
  if (resolved.kind === "str") return String(raw ?? "");
  if (resolved.kind === "list" || resolved.kind === "set") {
    const arr = Array.isArray(raw) ? raw : [];
    return arr.map((item, idx) => normalizeSolidityValue(ir, resolved.elem, item, `${where}[${idx}]`));
  }
  if (resolved.kind === "fun") {
    const entries = extractMapEntries(raw);
    return entries.map(([k, v], idx) => ({
      key: normalizeSolidityValue(ir, resolved.arg, k, `${where}[${idx}].key`),
      value: normalizeSolidityValue(ir, resolved.res, v, `${where}[${idx}].value`),
    }));
  }
  if (resolved.kind === "sum") {
    const decl = t0.kind === "const" ? ir.types.typedef(t0.name) : ir.types.named(t0, "sum");
    const sum = decl ? ir.types.resolve(decl.type) : resolved;
    const variants = ir.types.fields(sum);
    const tagStr = typeof raw === "string"
      ? raw
      : raw && typeof raw === "object" && "tag" in raw
        ? String((raw as { tag: unknown }).tag)
        : "";
    const ord = variants.findIndex((v) => v.fieldName === tagStr);
    if (ord < 0) {
      throw new Error(`${where}: unknown enum variant ${JSON.stringify(tagStr)}`);
    }
    if (!ir.types.tagged(sum)) return ord;
    const variant = variants[ord]!;
    const out: Record<string, unknown> = { tag: ord };
    const carried = ir.types.payload(variant);
    if (carried) {
      const payloadRaw = raw && typeof raw === "object" && "value" in raw
        ? (raw as { value: unknown }).value
        : raw;
      out[toSolidityCamel(variant.fieldName)] = normalizeSolidityValue(
        ir,
        carried,
        payloadRaw,
        `${where}.${variant.fieldName}`,
      );
    }
    return out;
  }
  if (resolved.kind === "rec") {
    const decl = t0.kind === "const" ? ir.types.typedef(t0.name) : ir.types.named(t0, "rec");
    const rec = decl ? ir.types.resolve(decl.type) : resolved;
    const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const f of ir.types.fields(rec)) {
      const fResolved = ir.types.resolve(f.fieldType);
      const val = normalizeSolidityValue(ir, f.fieldType, src[f.fieldName], `${where}.${f.fieldName}`);
      out[f.fieldName] = val;
      if (fResolved.kind === "list" || fResolved.kind === "set" || fResolved.kind === "fun") {
        out[`${f.fieldName}__len`] = Array.isArray(val) ? val.length : 0;
      }
    }
    return out;
  }
  return raw;
}

export function normalizeSolidityReplayFixture(
  ir: ModuleIR,
  traces: readonly Step[][],
): { readonly stepCount: number; readonly steps: readonly NormalizedSolidityStep[] } {
  const steps: NormalizedSolidityStep[] = [];
  for (let ti = 0; ti < traces.length; ti++) {
    const trace = traces[ti] ?? [];
    for (let si = 0; si < trace.length; si++) {
      const step = trace[si]!;
      const ev = step.event as (Record<string, unknown> & { type?: string }) | undefined;
      const hasEvent = Boolean(ev?.type);
      const eventType = ev?.type ?? "";
      const sender = typeof ev?.by === "string" ? ev.by : "";
      let stateObj: Record<string, unknown> = {};
      if (ir.roles.stateType && step.state !== undefined) {
        const resolved = ir.types.resolve(ir.roles.stateType);
        const normalized = normalizeSolidityValue(ir, ir.roles.stateType, step.state, `trace[${ti}][${si}].state`);
        stateObj = resolved.kind === "rec" && normalized && typeof normalized === "object" && !Array.isArray(normalized)
          ? normalized as Record<string, unknown>
          : { value: normalized };
      }
      steps.push({ traceIndex: ti, stepIndex: si, hasEvent, eventType, sender, state: stateObj });
    }
  }
  return { stepCount: steps.length, steps };
}

const MAX_REPLAY_ENV_BYTES = 48_000;

function chunkSolidityReplaySteps(steps: readonly NormalizedSolidityStep[]): string[] {
  if (!steps.length) return [];
  const payloads: string[] = [];
  let batch: NormalizedSolidityStep[] = [];
  for (const step of steps) {
    const nextBatch = [...batch, step];
    const encoded = JSON.stringify({ stepCount: nextBatch.length, steps: nextBatch });
    if (batch.length > 0 && Buffer.byteLength(encoded, "utf8") > MAX_REPLAY_ENV_BYTES) {
      payloads.push(JSON.stringify({ stepCount: batch.length, steps: batch }));
      batch = [step];
    } else {
      batch = nextBatch;
    }
  }
  if (batch.length > 0) {
    payloads.push(JSON.stringify({ stepCount: batch.length, steps: batch }));
  }
  return payloads;
}

async function replaySolidityOwner(req: ReplayRequest): Promise<StageOutcome> {
  if (!fs.existsSync(path.join(req.ownerDir, "foundry.toml"))) {
    return { ok: false, summary: `no foundry.toml found in ${req.ownerDir}`, cacheable: false };
  }
  const forgeExe = findBinary("forge", foundryExtraDirs());
  if (!forgeExe) {
    return {
      ok: false,
      summary: "forge is not installed",
      detail: "Install Foundry (https://book.getfoundry.sh) and ensure `forge` is on PATH.",
      cacheable: false,
    };
  }
  const pascalName = toSolidityPascal(req.spec.name);
  const relReplayPath = `test/gen/${pascalName}Replay.t.sol`;
  const absReplayPath = path.join(req.ownerDir, relReplayPath);
  if (!fs.existsSync(absReplayPath)) {
    return {
      ok: false,
      summary: `missing generated Solidity replay harness at ${relReplayPath}`,
      cacheable: false,
    };
  }

  let fixture: { readonly stepCount: number; readonly steps: readonly NormalizedSolidityStep[] };
  try {
    fixture = normalizeSolidityReplayFixture(req.model.ir, req.traces);
  } catch (error) {
    return {
      ok: false,
      summary: `Solidity replay fixture normalization failed for ${req.spec.name}`,
      detail: error instanceof Error ? error.message : String(error),
      cacheable: false,
    };
  }
  if (fixture.stepCount === 0) {
    return { ok: true, summary: `Foundry replay agrees with Quint on 0 traces`, cacheable: true };
  }

  const payloads = chunkSolidityReplaySteps(fixture.steps);
  const traceHash = digest(payloads.join("\n"));
  const fp = await fingerprintSolidity(req.ownerDir);
  const inputs = solidityInputFingerprint(req.ownerDir, "tests", "normal");
  const relOwner = path.relative(req.root, req.ownerDir).replaceAll(path.sep, "/");
  const kept = inputs
    ? await entry(req.root, "action", `solidity-replay:${relOwner}:${req.spec.name}`, {
      format: "solidity-replay-v1",
      fp: JSON.stringify(fp),
      inputs,
      traceHash,
      wireRoundtrip: String(Boolean(req.wireRoundtrip)),
    }, false)
    : undefined;
  const okSummary = `Foundry replay agrees with Quint on ${req.traces.length} traces`;
  if (kept && recall<boolean>(req.memory, kept)) {
    return { ok: true, summary: `${okSummary} (cached)`, cacheable: true };
  }

  for (const payload of payloads) {
    const r = await exec(
      forgeExe,
      ["test", "--match-path", relReplayPath, "--json"],
      req.ownerDir,
      { ...process.env, VIBESTACK_REPLAY_JSON: payload },
      undefined,
      req.memory.actionSignal,
    );
    const parsed = parseForgeTestJson(r.stdout);
    const ok = r.status === 0 && !r.stopped && parsed.failed === 0 && parsed.passed > 0;
    if (!ok) {
      const detail = parsed.failures.length
        ? parsed.failures.join("\n")
        : `${r.stdout}\n${r.stderr}`.trim();
      return {
        ok: false,
        summary: `Foundry replay disagreed with Quint on ${req.spec.name}`,
        detail: r.stopped ? `${r.stopped}\n${detail}`.trim() : detail,
        cacheable: false,
      };
    }
  }

  if (kept) store(req.memory, kept, true);
  return { ok: true, summary: okSummary, cacheable: true };
}

export async function verifyForgeDeployScript(
  ownerDir: string,
  forgeExe: string,
  signal?: AbortSignal,
): Promise<StageOutcome | undefined> {
  const scriptPath = path.join(ownerDir, "script", "Deploy.s.sol");
  if (!fs.existsSync(scriptPath)) return undefined;
  const r = await exec(forgeExe, ["script", "script/Deploy.s.sol", "--offline"], ownerDir, process.env, undefined, signal);
  if (r.status === 0 && !r.stopped) return undefined;
  const output = `${r.stdout}\n${r.stderr}`.trim();
  return {
    ok: false,
    summary: "Foundry deploy script dry-run failed (script/Deploy.s.sol)",
    detail: r.stopped ? `${r.stopped}\n${output}`.trim() : output,
    cacheable: false,
  };
}

async function testSolidityOwner(req: TestRequest): Promise<StageOutcome | undefined> {
  const prep = await prepareFoundryStage(req.ownerDir, "tests", req.mode);
  if (!prep || "ok" in prep) return prep;
  const { forgeExe, fp, inputs } = prep;
  const kept = !req.fresh && inputs
    ? await entry(req.root, "tests", req.dirPrefix, { format: "solidity-tests-v2", fp: JSON.stringify(fp), inputs, mode: req.mode })
    : undefined;
  if (kept && recall<boolean>(req.memory, kept)) {
    return { ok: true, summary: "Foundry tests pass (cached)", detail: "", cacheable: true };
  }

  const r = await exec(forgeExe, ["test", "--json"], req.ownerDir, process.env, undefined, req.memory.actionSignal);
  const ok = r.status === 0 && !r.stopped;
  const parsed = parseForgeTestJson(r.stdout);
  if (!ok) {
    const detail = parsed.failures.length ? parsed.failures.join("\n") : `${r.stdout}\n${r.stderr}`.trim();
    return {
      ok: false,
      summary: `Foundry tests failed (${parsed.failed || 1} failed)`,
      detail,
      cacheable: false,
    };
  }

  const deployFailure = await verifyForgeDeployScript(req.ownerDir, forgeExe, req.memory.actionSignal);
  if (deployFailure) return deployFailure;

  if (kept) store(req.memory, kept, true);
  return {
    ok: true,
    summary: `Foundry tests pass (${parsed.passed} passed${parsed.skipped ? `, ${parsed.skipped} skipped` : ""})`,
    detail: "",
    cacheable: true,
  };
}

export function parseSlitherJson(stdout: string): SolidityAuditResult {
  const trimmed = stdout.trim();
  const start = trimmed.indexOf("{");
  if (start < 0) return { ok: true, tool: "slither", findings: [] };
  try {
    const parsed = JSON.parse(trimmed.slice(start)) as {
      results?: { detectors?: { impact?: string; check?: string; description?: string }[] };
    };
    const detectors = Array.isArray(parsed.results?.detectors) ? parsed.results.detectors : [];
    const findings: SolidityAuditFinding[] = detectors
      .filter((d) => d.impact === "High" || d.impact === "Medium")
      .map((d) => ({
        severity: String(d.impact ?? "High"),
        check: String(d.check ?? "slither"),
        description: String(d.description ?? "").trim(),
      }));
    return { ok: findings.length === 0, tool: "slither", findings };
  } catch {
    return { ok: true, tool: "slither", findings: [] };
  }
}

export function parseAderynJson(jsonText: string): SolidityAuditResult {
  try {
    const parsed = JSON.parse(jsonText) as {
      high_issues?: { issues?: { title?: string; description?: string; detector_name?: string; instances?: unknown[] }[] };
    };
    const rawIssues = Array.isArray(parsed.high_issues?.issues) ? parsed.high_issues.issues : [];
    const findings: SolidityAuditFinding[] = rawIssues.map((issue) => ({
      severity: "High",
      check: String(issue.detector_name ?? issue.title ?? "aderyn"),
      description: `${issue.title ?? ""}${issue.description ? `: ${issue.description}` : ""}${Array.isArray(issue.instances) ? ` (${issue.instances.length} instance(s))` : ""}`.trim(),
    }));
    return { ok: findings.length === 0, tool: "aderyn", findings };
  } catch {
    return { ok: true, tool: "aderyn", findings: [] };
  }
}

export async function runSolidityStaticAudit(
  req: VerifyRequest,
  tool: "slither" | "aderyn",
): Promise<StageOutcome> {
  const exe = findBinary(tool, foundryExtraDirs());
  if (!exe) {
    const strict = Boolean(process.env.CI);
    const installCmd = tool === "aderyn" ? "cargo install aderyn" : "pip install slither-analyzer";
    return {
      ok: !strict,
      summary: strict
        ? `${tool} is not installed (required when running Solidity static audit in CI)`
        : `${tool} skipped (not installed; install with \`${installCmd}\`)`,
      detail: `Install ${tool} with \`${installCmd}\` to run Solidity static security auditing.`,
      cacheable: false,
    };
  }

  const { kept, cached } = await lookupSolidityVerifyCache(
    req,
    `solidity-verify-${tool}`,
    `solidity-verify-${tool}-v1`,
    false,
    { tool },
  );
  if (cached) return cached;

  if (tool === "slither") {
    const r = await exec(
      exe,
      [".", "--foundry-ignore-compile", "--exclude-dependencies", "--filter-paths", "test/|script/|lib/|src/gen/", "--json", "-"],
      req.ownerDir,
      process.env,
      undefined,
      req.memory.actionSignal,
    );
    const parsed = parseSlitherJson(r.stdout);
    if (!parsed.ok) {
      return {
        ok: false,
        summary: `Slither found ${parsed.findings.length} high/medium severity finding(s)`,
        detail: parsed.findings.map((f) => `[${f.severity}] ${f.check}: ${f.description}`).join("\n"),
        cacheable: false,
      };
    }
    if (r.stopped || (r.status !== 0 && !r.stdout.includes('"results"'))) {
      const out = `${r.stdout}\n${r.stderr}`.trim();
      return {
        ok: false,
        summary: "Slither static audit failed",
        detail: r.stopped ? `${r.stopped}\n${out}`.trim() : out,
        cacheable: false,
      };
    }
    const okSummary = "Slither static audit passed (0 high/medium findings)";
    if (kept) store(req.memory, kept, okSummary);
    return { ok: true, summary: okSummary, detail: "", cacheable: true };
  }

  const cacheDir = cacheDirectory(req.root);
  fs.mkdirSync(cacheDir, { recursive: true });
  const reportPath = path.join(cacheDir, `aderyn-${digest(req.ownerDir).slice(0, 8)}.json`);
  const r = await exec(
    exe,
    [".", "--src", "src", "--path-excludes", "gen/", "--skip-build", "--skip-cloc", "--skip-update-check", "--highs-only", "-o", reportPath],
    req.ownerDir,
    process.env,
    undefined,
    req.memory.actionSignal,
  );
  if (r.stopped || (r.status !== 0 && !fs.existsSync(reportPath))) {
    const out = `${r.stdout}\n${r.stderr}`.trim();
    return {
      ok: false,
      summary: "Aderyn static audit failed",
      detail: r.stopped ? `${r.stopped}\n${out}`.trim() : out,
      cacheable: false,
    };
  }
  const reportText = fs.existsSync(reportPath) ? fs.readFileSync(reportPath, "utf8") : "{}";
  const parsed = parseAderynJson(reportText);
  if (!parsed.ok) {
    return {
      ok: false,
      summary: `Aderyn found ${parsed.findings.length} high severity finding(s)`,
      detail: parsed.findings.map((f) => `[${f.severity}] ${f.check}: ${f.description}`).join("\n"),
      cacheable: false,
    };
  }
  const okSummary = "Aderyn static audit passed (0 high findings)";
  if (kept) store(req.memory, kept, okSummary);
  return { ok: true, summary: okSummary, detail: "", cacheable: true };
}

async function lookupSolidityVerifyCache(
  req: VerifyRequest,
  keyName: string,
  format: string,
  isNightly: boolean,
  extra: Record<string, string>,
): Promise<{ kept: Awaited<ReturnType<typeof entry>> | undefined; cached?: StageOutcome }> {
  const fp = await fingerprintSolidity(req.ownerDir);
  const inputs = solidityInputFingerprint(req.ownerDir, "tests", isNightly ? "nightly" : "normal");
  const kept = inputs
    ? await entry(req.root, "action", `${keyName}:${req.dirPrefix}`, {
      format,
      fp: JSON.stringify(fp),
      inputs,
      ...extra,
    }, false)
    : undefined;
  const cachedSummary = kept ? recall<string>(req.memory, kept) : undefined;
  return cachedSummary
    ? { kept, cached: { ok: true, summary: `${cachedSummary} (cached)`, detail: "", cacheable: true } }
    : { kept };
}

async function verifySolidityOwner(req: VerifyRequest): Promise<StageOutcome | undefined> {
  const verifyMode = req.owner.stages.verify;
  const auditMode = req.owner.stages.audit;

  if (verifyMode === "slither" || verifyMode === "aderyn") {
    if (auditMode === "skip") return undefined;
    return runSolidityStaticAudit(req, verifyMode);
  }
  if (verifyMode === "audit") {
    if (auditMode === "skip") return undefined;
    const hasAderyn = Boolean(findBinary("aderyn", foundryExtraDirs()));
    const hasSlither = Boolean(findBinary("slither", foundryExtraDirs()));
    if (!hasAderyn && !hasSlither) {
      return runSolidityStaticAudit(req, "aderyn");
    }
    const summaries: string[] = [];
    const tools: ("aderyn" | "slither")[] = [];
    if (hasAderyn) tools.push("aderyn");
    if (hasSlither) tools.push("slither");
    for (const tool of tools) {
      const res = await runSolidityStaticAudit(req, tool);
      if (!res.ok) return res;
      summaries.push(res.summary);
    }
    return { ok: true, summary: summaries.join("; "), detail: "", cacheable: true };
  }
  if (verifyMode !== "halmos" && verifyMode !== "kontrol") {
    if (auditMode !== "skip" && auditMode !== undefined && fs.existsSync(path.join(req.ownerDir, "src"))) {
      const tool = findBinary("aderyn", foundryExtraDirs())
        ? "aderyn"
        : findBinary("slither", foundryExtraDirs())
          ? "slither"
          : undefined;
      if (tool) return runSolidityStaticAudit(req, tool);
    }
    return undefined;
  }

  const isNightly = (req as VerifyRequest & { readonly mode?: TestProfile }).mode === "nightly"
    || process.env.VIBESTACK_NIGHTLY === "1";

  if (verifyMode === "kontrol") {
    const kontrolExe = findBinary("kontrol", foundryExtraDirs());
    if (!kontrolExe) {
      const strict = Boolean(process.env.CI);
      return {
        ok: !strict,
        summary: strict
          ? 'kontrol is not installed (required when verify is "kontrol" in CI)'
          : "Kontrol skipped (not installed; install with `kup install kontrol`)",
        detail: "Install Kontrol with `kup install kontrol` to run K-framework symbolic verification.",
        cacheable: false,
      };
    }
    const { kept, cached } = await lookupSolidityVerifyCache(
      req,
      "solidity-verify-kontrol",
      "solidity-verify-kontrol-v1",
      isNightly,
      { nightly: String(isNightly) },
    );
    if (cached) return cached;
    const args = isNightly ? ["prove", "--max-depth", "1000"] : ["prove"];
    const r = await exec(kontrolExe, args, req.ownerDir, process.env, undefined, req.memory.actionSignal);
    const output = `${r.stdout}\n${r.stderr}`.trim();
    const ok = r.status === 0 && !r.stopped;
    const okSummary = `Kontrol proofs verified${isNightly ? " (nightly)" : ""}`;
    if (ok && kept) store(req.memory, kept, okSummary);
    return {
      ok,
      summary: ok ? okSummary : "Kontrol verification failed",
      detail: ok ? "" : (r.stopped ? `${r.stopped}\n${output}`.trim() : output),
      cacheable: ok,
    };
  }

  const halmosExe = findBinary("halmos", foundryExtraDirs());
  if (!halmosExe) {
    const strict = Boolean(process.env.CI);
    return {
      ok: !strict,
      summary: strict
        ? "halmos is not installed (required when verify is \"halmos\" in CI)"
        : "Halmos skipped (not installed; install with `uv tool install halmos`)",
      detail: "Install Halmos with `uv tool install halmos` or `pip install halmos` to run symbolic verification.",
      cacheable: false,
    };
  }

  if (!hasHalmosTests(req.ownerDir)) {
    return {
      ok: true,
      summary: "Halmos found no check_* harnesses",
      detail: "",
      cacheable: true,
    };
  }

  const loopBound = isNightly ? "4" : "2";
  const { kept, cached } = await lookupSolidityVerifyCache(
    req,
    "solidity-verify",
    "solidity-verify-halmos-v1",
    isNightly,
    { loopBound },
  );
  if (cached) return cached;

  const r = await exec(
    halmosExe,
    ["--root", req.ownerDir, "--solver-timeout-assertion", "30000", "--loop", loopBound],
    req.ownerDir,
    process.env,
    undefined,
    req.memory.actionSignal,
  );
  const output = `${r.stdout}\n${r.stderr}`.trim();
  const parsed = parseHalmosOutput(output);
  const ok = r.status === 0 && !r.stopped && parsed.ok;

  if (!ok) {
    const ruleOrigins = new Map<string, string>();
    for (const model of req.models.values()) {
      for (const rule of [...model.always, ...model.steps.map((s) => s.name)]) {
        const orig = model.ir.origin(rule);
        if (orig) ruleOrigins.set(rule.toLowerCase(), `${model.source}, "${orig.rule}"`);
      }
    }
    const cited = parsed.counterexamples.map((cx) => {
      const ruleName = cx.test.replace(/^check_/, "").toLowerCase();
      const citation = ruleOrigins.get(ruleName);
      return citation ? `${cx.test} (${citation})\n${cx.detail}` : `${cx.test}\n${cx.detail}`;
    });
    return {
      ok: false,
      summary: `Halmos found ${parsed.failed || 1} counterexample(s)`,
      detail: cited.length ? cited.join("\n\n") : output,
      cacheable: false,
    };
  }

  const okSummary = `Halmos verified ${parsed.passed} check(s) (loop bound ${loopBound})`;
  if (kept) store(req.memory, kept, okSummary);
  return {
    ok: true,
    summary: okSummary,
    detail: "",
    cacheable: true,
  };
}

export const solidityTarget: TargetBackend = {
  id: "solidity",
  label: "Solidity (Foundry)",
  mode: "contract-conformance",
  extensions: SOLIDITY_EXTENSIONS,
  manifestFiles: SOLIDITY_MANIFESTS,
  lockFiles: SOLIDITY_LOCKFILES,
  ignoreDirs: SOLIDITY_IGNORE_DIRS,
  emitOwner: emitSolidityOwner,
  replay: replaySolidityOwner,
  typecheck: typecheckSolidityOwner,
  runTests: testSolidityOwner,
  verify: verifySolidityOwner,
  fingerprint: fingerprintSolidity,
  fastStamps: solidityFastStamps,
  inputFingerprint: solidityInputFingerprint,
  isTestFile(relPosixPath: string): boolean {
    return /\.t\.sol$/.test(relPosixPath);
  },
};
