import fs from "node:fs";
import path from "node:path";
import { entry, recall, store, withTestsTools } from "../cache.ts";
import { cacheDirectory } from "../config.ts";
import { emitPythonOwner } from "../gen/python.ts";
import { lintPolyglotOwner } from "../lint-polyglot.ts";
import { exec, formatStamp, onPath, writeWhole } from "../run.ts";
import type { TestProfile } from "../testing/profile.ts";
import { digest, fileDigestIfExists } from "../util.ts";
import { isFormatSkipped, probeToolVersion, runGroupedReplayBatch } from "./shared.ts";
import type {
  ReplayRequest,
  StageOutcome,
  TargetBackend,
  TargetFingerprint,
  TestRequest,
  TypecheckRequest,
  VerifyRequest,
} from "./types.ts";

const PY_EXTENSIONS = [".py", ".pyi"] as const;
const PY_MANIFESTS = ["pyproject.toml"] as const;
const PY_LOCKFILES = ["uv.lock", "poetry.lock", "requirements.txt"] as const;
const PY_IGNORE_DIRS = [
  ".venv", "venv", "__pycache__", ".pytest_cache", ".ruff_cache",
  ".mypy_cache", "dist", "build", ".git", "node_modules",
] as const;
const PY_IGNORE_SET = new Set<string>(PY_IGNORE_DIRS);

interface PythonStageCache {
  readonly ok: boolean;
  readonly summary: string;
  readonly detail: string;
}

interface ResolvedPyTool {
  readonly exe: string;
  readonly prefix: string[];
  readonly viaUv: boolean;
}

function wireJson(value: unknown): string {
  return JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
}

function walkPythonFiles(dir: string, relBase: string, out: string[]): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const item of entries) {
    if (item.isDirectory()) {
      if (PY_IGNORE_SET.has(item.name) || item.name.startsWith(".")) continue;
      walkPythonFiles(path.join(dir, item.name), relBase ? `${relBase}/${item.name}` : item.name, out);
    } else if (item.isFile()) {
      const rel = relBase ? `${relBase}/${item.name}` : item.name;
      if (item.name.endsWith(".py") || item.name.endsWith(".pyi") || item.name === "_vibestack.semgrep.yml") {
        out.push(rel);
      }
    }
  }
}

function collectOwnerFiles(ownerDir: string): string[] {
  const files: string[] = [];
  for (const name of [...PY_MANIFESTS, ...PY_LOCKFILES, "pyrightconfig.json", "ruff.toml", ".ruff.toml"]) {
    if (fs.existsSync(path.join(ownerDir, name))) files.push(name);
  }
  walkPythonFiles(ownerDir, "", files);
  return [...new Set(files)].sort();
}

function isPythonTestFile(relPosixPath: string): boolean {
  return /^tests?\/(?:.*\/)?(?:test_.*\.py|.*_test\.py)$/.test(relPosixPath);
}

function isPythonDriverOrExploreFile(relPosixPath: string): boolean {
  return /^tests?\/drivers\//.test(relPosixPath) || /^tests?\/bombadil\./.test(relPosixPath);
}

function computePythonFingerprint(ownerDir: string, kind: "types" | "tests" | "driver", mode: string): string | undefined {
  if (!fs.existsSync(ownerDir)) return undefined;
  let files = collectOwnerFiles(ownerDir);
  if (kind === "driver") {
    files = files.filter((rel) => !isPythonTestFile(rel));
  } else if (kind === "tests") {
    files = files.filter((rel) => !isPythonDriverOrExploreFile(rel));
  }
  const parts = [`python-inputs-v3:${kind}:${mode}`];
  for (const rel of files) {
    const abs = path.join(ownerDir, rel);
    parts.push(`${rel}:${fileDigestIfExists(abs)}`);
  }
  return digest(parts.join("\n"));
}

function collectPythonStamps(root: string, ownerDir: string, clock?: { maxCtimeMs: number }): readonly [string, string][] {
  const out: [string, string][] = [];
  for (const rel of collectOwnerFiles(ownerDir)) {
    const abs = path.join(ownerDir, rel);
    try {
      const stat = fs.statSync(abs, { bigint: true });
      if (clock && !rel.startsWith("gen/")) {
        const ctimeMs = Number(stat.ctimeNs / 1_000_000n);
        if (ctimeMs > clock.maxCtimeMs) clock.maxCtimeMs = ctimeMs;
      }
      out.push([path.relative(root, abs).replaceAll(path.sep, "/"), formatStamp(stat)]);
    } catch {
      continue;
    }
  }
  return out;
}

function executableInVenv(baseDir: string, tool: string): string | undefined {
  const binDir = process.platform === "win32" ? "Scripts" : "bin";
  const ext = process.platform === "win32" ? ".exe" : "";
  const candidate = path.join(baseDir, ".venv", binDir, `${tool}${ext}`);
  try {
    fs.accessSync(candidate, fs.constants.X_OK);
    return candidate;
  } catch {
    return undefined;
  }
}

function venvPythonLibNames(baseDir: string): string[] {
  try {
    const cfg = fs.readFileSync(path.join(baseDir, ".venv", "pyvenv.cfg"), "utf8").replace(/^\uFEFF/, "");
    const version = /^\s*version(?:_info)?\s*=\s*(\d+)\.(\d+)/m.exec(cfg);
    if (!version) return [];
    const plain = `python${version[1]}.${version[2]}`;
    const freeThreaded = `${plain}t`;
    // The cfg version line reads the same for a free-threaded build, so when
    // both same-version trees exist the fixed order would guess. The venv
    // names its own interpreter: the cfg `executable` basename, the target
    // of the unversioned bin links, or the sole versioned bin entry.
    const named = (name: string): string | undefined =>
      name === plain || name === freeThreaded ? name : undefined;
    const executable = /^\s*executable\s*=\s*(.+?)\s*$/m.exec(cfg)?.[1];
    let preferred = executable ? named(path.basename(executable.replace(/\\/g, "/")).replace(/\.exe$/i, "")) : undefined;
    if (!preferred) {
      const binDir = path.join(baseDir, ".venv", "bin");
      for (const link of ["python3", "python"]) {
        try {
          preferred = named(path.basename(fs.readlinkSync(path.join(binDir, link))));
        } catch {
          preferred = undefined;
        }
        if (preferred) break;
      }
      if (!preferred) {
        try {
          const entries = fs.readdirSync(binDir).filter((entry) => named(entry));
          if (entries.length === 1) preferred = entries[0];
        } catch {
          preferred = undefined;
        }
      }
    }
    return preferred === freeThreaded ? [freeThreaded, plain] : [plain, freeThreaded];
  } catch {
    return [];
  }
}

function venvSitePackagesDir(baseDir: string): string | undefined {
  if (process.platform === "win32") {
    const winDir = path.join(baseDir, ".venv", "Lib", "site-packages");
    return fs.existsSync(winDir) ? winDir : undefined;
  }
  const libDir = path.join(baseDir, ".venv", "lib");
  if (!fs.existsSync(libDir)) return undefined;
  for (const name of venvPythonLibNames(baseDir)) {
    const sp = path.join(libDir, name, "site-packages");
    if (fs.existsSync(sp)) return sp;
  }
  try {
    for (const item of fs.readdirSync(libDir, { withFileTypes: true })) {
      if (item.isDirectory() && item.name.startsWith("python")) {
        const sp = path.join(libDir, item.name, "site-packages");
        if (fs.existsSync(sp)) return sp;
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function readVenvDistVersion(baseDir: string, pkgName: string): string | undefined {
  const sp = venvSitePackagesDir(baseDir);
  if (!sp) return undefined;
  const norm = pkgName.toLowerCase().replaceAll("-", "_");
  try {
    for (const item of fs.readdirSync(sp)) {
      if (!item.endsWith(".dist-info")) continue;
      const lower = item.toLowerCase();
      if (!lower.startsWith(`${norm}-`)) continue;
      const meta = path.join(sp, item, "METADATA");
      if (!fs.existsSync(meta)) continue;
      const match = /^Version:\s*(.+)$/m.exec(fs.readFileSync(meta, "utf8"));
      if (match) return `${pkgName} ${match[1]!.trim()}`;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function hasPytestXdist(ownerDir: string, root?: string): boolean {
  for (const base of [ownerDir, ...(root && path.resolve(root) !== path.resolve(ownerDir) ? [root] : [])]) {
    const sp = venvSitePackagesDir(base);
    if (sp && fs.existsSync(path.join(sp, "xdist"))) return true;
  }
  return false;
}

function hasPyrightConfig(ownerDir: string): boolean {
  if (fs.existsSync(path.join(ownerDir, "pyrightconfig.json"))) return true;
  const pyproj = path.join(ownerDir, "pyproject.toml");
  if (!fs.existsSync(pyproj)) return false;
  try {
    return /^\s*\[tool\.(?:based)?pyright\]/m.test(fs.readFileSync(pyproj, "utf8"));
  } catch {
    return false;
  }
}

function pyprojectMentions(ownerDir: string, tool: string): boolean {
  const pyproj = path.join(ownerDir, "pyproject.toml");
  if (!fs.existsSync(pyproj)) return false;
  try {
    return new RegExp(`\\b${tool.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(fs.readFileSync(pyproj, "utf8"));
  } catch {
    return false;
  }
}

function resolvePythonTool(tool: string, ownerDir: string, root?: string): ResolvedPyTool | undefined {
  const ownerVenv = executableInVenv(ownerDir, tool);
  if (ownerVenv) return { exe: ownerVenv, prefix: [], viaUv: false };
  if (root && path.resolve(root) !== path.resolve(ownerDir)) {
    const rootVenv = executableInVenv(root, tool);
    if (rootVenv) return { exe: rootVenv, prefix: [], viaUv: false };
  }
  const onPathBin = onPath(tool);
  if (onPathBin) return { exe: onPathBin, prefix: [], viaUv: false };
  const uvBin = onPath("uv");
  if (uvBin) {
    if (fs.existsSync(path.join(ownerDir, ".venv"))) {
      return { exe: uvBin, prefix: ["run", "--no-sync", tool], viaUv: true };
    }
    if (fs.existsSync(path.join(ownerDir, "uv.lock")) || pyprojectMentions(ownerDir, tool)) {
      return { exe: uvBin, prefix: ["run", tool], viaUv: true };
    }
  }
  return undefined;
}

function resolvePythonInterpreter(ownerDir: string, root?: string): ResolvedPyTool | undefined {
  const direct = executableInVenv(ownerDir, "python3") ?? executableInVenv(ownerDir, "python");
  if (direct) return { exe: direct, prefix: [], viaUv: false };
  if (root && path.resolve(root) !== path.resolve(ownerDir)) {
    const rootPy = executableInVenv(root, "python3") ?? executableInVenv(root, "python");
    if (rootPy) return { exe: rootPy, prefix: [], viaUv: false };
  }
  const onPathPy = onPath("python3") ?? onPath("python");
  if (onPathPy) return { exe: onPathPy, prefix: [], viaUv: false };
  const uvBin = onPath("uv");
  if (uvBin && fs.existsSync(path.join(ownerDir, ".venv"))) {
    return { exe: uvBin, prefix: ["run", "--no-sync", "python"], viaUv: true };
  }
  return undefined;
}

function resolvePytestCommand(ownerDir: string, root?: string): ResolvedPyTool | undefined {
  const direct = resolvePythonTool("pytest", ownerDir, root);
  if (direct) return direct;
  const venvPy = executableInVenv(ownerDir, "python3") ?? executableInVenv(ownerDir, "python");
  if (venvPy) return { exe: venvPy, prefix: ["-m", "pytest"], viaUv: false };
  const py3 = onPath("python3");
  if (py3) return { exe: py3, prefix: ["-m", "pytest"], viaUv: false };
  return undefined;
}

function resolvePythonExecutable(ownerDir: string, root?: string): string | undefined {
  const own = executableInVenv(ownerDir, "python3") ?? executableInVenv(ownerDir, "python");
  if (own) return own;
  if (root && path.resolve(root) !== path.resolve(ownerDir)) {
    const parent = executableInVenv(root, "python3") ?? executableInVenv(root, "python");
    if (parent) return parent;
  }
  return onPath("python3") ?? onPath("python");
}

export function buildPythonEnv(ownerDir: string, extra?: Record<string, string>, root?: string): NodeJS.ProcessEnv {
  const pathParts: string[] = [ownerDir];
  const srcDir = path.join(ownerDir, "src");
  if (fs.existsSync(srcDir)) pathParts.push(srcDir);
  if (process.env.PYTHONPATH) pathParts.push(process.env.PYTHONPATH);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PYTHONPATH: pathParts.join(path.delimiter),
    PYTHONPYCACHEPREFIX: path.join(cacheDirectory(root ?? ownerDir), "pycache"),
    ...extra,
  };
  delete env.PYTHONDONTWRITEBYTECODE;
  return env;
}

async function probeResolvedVersion(
  tool: ResolvedPyTool | undefined,
  cwd: string,
  distPkg?: { ownerDir: string; root?: string; name: string },
): Promise<string | undefined> {
  if (!tool) return undefined;
  if (distPkg) {
    const fast = readVenvDistVersion(distPkg.ownerDir, distPkg.name)
      ?? (distPkg.root && path.resolve(distPkg.root) !== path.resolve(distPkg.ownerDir)
        ? readVenvDistVersion(distPkg.root, distPkg.name)
        : undefined);
    if (fast) return fast;
  }
  return probeToolVersion(tool.exe, [...tool.prefix, "--version"], cwd);
}

const fingerprintCache = new Map<string, Promise<TargetFingerprint>>();
const MAX_FINGERPRINT_CACHE = 64;

function binStamp(bin: string | undefined): string {
  if (!bin) return "";
  try {
    return `${bin}@${formatStamp(fs.statSync(bin, { bigint: true }))}`;
  } catch {
    return bin;
  }
}

function toolSignature(tool: ResolvedPyTool | undefined): string {
  return tool ? `${binStamp(tool.exe)}\0${tool.prefix.join(" ")}` : "";
}

function resolvePipAuditBin(ownerDir: string, root?: string): string | undefined {
  const ownerVenv = executableInVenv(ownerDir, "pip-audit");
  if (ownerVenv) return ownerVenv;
  if (root && path.resolve(root) !== path.resolve(ownerDir)) {
    const rootVenv = executableInVenv(root, "pip-audit");
    if (rootVenv) return rootVenv;
  }
  return onPath("pip-audit");
}

async function fingerprintPython(ownerDir: string, root?: string): Promise<TargetFingerprint> {
  const cwd = fs.existsSync(ownerDir) ? ownerDir : process.cwd();
  const pyBin = resolvePythonExecutable(ownerDir, root);
  const uvBin = onPath("uv");
  const pyrightTool = resolvePythonTool("pyright", ownerDir, root);
  const basedpyrightTool = resolvePythonTool("basedpyright", ownerDir, root);
  const tyTool = resolvePythonTool("ty", ownerDir, root);
  const ruffTool = resolvePythonTool("ruff", ownerDir, root);
  const semgrepBin = onPath("semgrep");
  const crosshairTool = resolvePythonTool("crosshair", ownerDir, root);
  const pipAuditBin = resolvePipAuditBin(ownerDir, root);
  const cacheKey = [
    ownerDir,
    root ?? "",
    binStamp(pyBin),
    binStamp(uvBin),
    toolSignature(pyrightTool),
    toolSignature(basedpyrightTool),
    toolSignature(tyTool),
    toolSignature(ruffTool),
    binStamp(semgrepBin),
    toolSignature(crosshairTool),
    binStamp(pipAuditBin),
  ].join("\x01");
  const cached = fingerprintCache.get(cacheKey);
  if (cached) return cached;
  const pending = (async (): Promise<TargetFingerprint> => {
    const [pyVer, uvVer, pyrightVer, basedpyrightVer, tyVer, ruffVer, semgrepVer, crosshairVer, pipAuditVer] = await Promise.all([
      probeToolVersion(pyBin, ["--version"], cwd),
      probeToolVersion(uvBin, ["--version"], cwd),
      probeResolvedVersion(pyrightTool, cwd, { ownerDir, root, name: "pyright" }),
      probeResolvedVersion(basedpyrightTool, cwd, { ownerDir, root, name: "basedpyright" }),
      probeResolvedVersion(tyTool, cwd, { ownerDir, root, name: "ty" }),
      probeResolvedVersion(ruffTool, cwd, { ownerDir, root, name: "ruff" }),
      probeToolVersion(semgrepBin, ["--version"], cwd),
      probeResolvedVersion(crosshairTool, cwd, { ownerDir, root, name: "crosshair-tool" }),
      probeToolVersion(pipAuditBin, ["--version"], cwd),
    ]);
    const extra: Record<string, string> = {};
    if (uvVer) extra.uv = uvVer;
    if (pyrightVer) extra.pyright = pyrightVer;
    if (basedpyrightVer) extra.basedpyright = basedpyrightVer;
    if (tyVer) extra.ty = tyVer;
    if (ruffVer) extra.ruff = ruffVer;
    if (semgrepVer) extra.semgrep = semgrepVer;
    if (crosshairVer) extra.crosshair = crosshairVer;
    if (pipAuditVer) extra.pipAudit = pipAuditVer;
    return {
      id: "python",
      version: pyVer ?? "unknown",
      ...(Object.keys(extra).length ? { extra } : {}),
    };
  })();
  if (fingerprintCache.size >= MAX_FINGERPRINT_CACHE) fingerprintCache.clear();
  fingerprintCache.set(cacheKey, pending);
  pending.catch(() => fingerprintCache.delete(cacheKey));
  return pending;
}

interface PythonReplayItem {
  readonly req: ReplayRequest;
  readonly traceContent: string;
  readonly kept: Awaited<ReturnType<typeof entry>> | undefined;
  readonly okSummary: string;
  readonly resolve: (outcome: StageOutcome) => void;
}

const pythonReplayQueues = new Map<string, { items: PythonReplayItem[]; scheduled: boolean }>();

const DIRECT_REPLAY_SNIPPET = "from gen.test_replay import test_initial_invariants, test_replay_traces; test_initial_invariants(); test_replay_traces()";

async function runPythonReplayItems(items: readonly PythonReplayItem[]): Promise<void> {
  if (items.length === 0) return;
  const first = items[0]!.req;
  const pyCmd = resolvePythonInterpreter(first.ownerDir, first.root);
  if (!pyCmd) {
    for (const item of items) {
      item.resolve({ ok: false, summary: "python3 is not installed; cannot replay Python core" });
    }
    return;
  }

  const combinedContent = items.map((i) => i.traceContent).join("");
  const cacheDir = cacheDirectory(first.root);
  const label = items.length === 1
    ? first.spec.name
    : `batch-${digest(items.map((i) => i.req.spec.name).join(",")).slice(0, 10)}`;
  const traceFile = path.join(cacheDir, `replay-python-${label}.jsonl`);
  writeWhole(traceFile, combinedContent);

  const env = buildPythonEnv(first.ownerDir, {
    VIBESTACK_REPLAY_TRACES: traceFile,
    ...(first.wireRoundtrip ? { VIBESTACK_WIRE_ROUNDTRIP: "1" } : {}),
  }, first.root);
  const outcome = await exec(
    pyCmd.exe,
    [...pyCmd.prefix, "-c", DIRECT_REPLAY_SNIPPET],
    first.ownerDir,
    env,
    undefined,
    first.memory.actionSignal,
  );
  const detail = `${outcome.stdout}${outcome.stderr}${outcome.stopped ? `\n${outcome.stopped}` : ""}`.trim();
  const ok = outcome.status === 0 && !outcome.stopped;
  if (ok) {
    for (const item of items) {
      if (item.kept) store(item.req.memory, item.kept, true);
      item.resolve({ ok: true, summary: item.okSummary, detail, cacheable: true });
    }
    return;
  }

  if (items.length === 1) {
    items[0]!.resolve({
      ok: false,
      summary: `generated Python disagreed with Quint during replay for ${first.spec.name}`,
      detail,
      cacheable: false,
    });
    return;
  }

  for (const item of items) {
    const singleFile = path.join(cacheDirectory(item.req.root), `replay-python-${item.req.spec.name}.jsonl`);
    writeWhole(singleFile, item.traceContent);
    const singleEnv = buildPythonEnv(item.req.ownerDir, {
      VIBESTACK_REPLAY_TRACES: singleFile,
      ...(item.req.wireRoundtrip ? { VIBESTACK_WIRE_ROUNDTRIP: "1" } : {}),
    }, item.req.root);
    const singleOut = await exec(
      pyCmd.exe,
      [...pyCmd.prefix, "-c", DIRECT_REPLAY_SNIPPET],
      item.req.ownerDir,
      singleEnv,
      undefined,
      item.req.memory.actionSignal,
    );
    const singleDetail = `${singleOut.stdout}${singleOut.stderr}${singleOut.stopped ? `\n${singleOut.stopped}` : ""}`.trim();
    const singleOk = singleOut.status === 0 && !singleOut.stopped;
    if (singleOk && item.kept) store(item.req.memory, item.kept, true);
    item.resolve({
      ok: singleOk,
      summary: singleOk
        ? item.okSummary
        : `generated Python disagreed with Quint during replay for ${item.req.spec.name}`,
      detail: singleDetail,
      cacheable: singleOk,
    });
  }
}

async function preparePythonReplayItem(req: ReplayRequest): Promise<
  | { readonly immediate: StageOutcome }
  | { readonly traceContent: string; readonly kept: Awaited<ReturnType<typeof entry>> | undefined; readonly okSummary: string }
> {
  const testFile = path.join(req.ownerDir, "gen", "test_replay.py");
  if (!fs.existsSync(testFile)) {
    return { immediate: { ok: false, summary: `no generated Python replay harness found at ${testFile}` } };
  }
  const pyCmd = resolvePythonInterpreter(req.ownerDir, req.root);
  if (!pyCmd) {
    return { immediate: { ok: false, summary: "python3 is not installed; cannot replay Python core" } };
  }
  const lines = req.traces.map((trace) => wireJson({ spec: req.spec.name, trace }));
  const traceContent = `${lines.join("\n")}\n`;
  const traceHash = digest(traceContent);
  const fp = await fingerprintPython(req.ownerDir, req.root);
  const genInputs = computePythonFingerprint(path.join(req.ownerDir, "gen"), "tests", "normal");
  const relOwner = path.relative(req.root, req.ownerDir).replaceAll(path.sep, "/");
  const kept = genInputs
    ? await entry(req.root, "action", `py-replay:${relOwner}:${req.spec.name}`, {
      format: "py-replay-v2",
      fp: JSON.stringify(fp),
      inputs: genInputs,
      traceHash,
      wireRoundtrip: String(Boolean(req.wireRoundtrip)),
    }, false)
    : undefined;
  const okSummary = `generated Python agrees with Quint on ${req.traces.length} traces`;
  if (kept && recall<boolean>(req.memory, kept)) {
    return { immediate: { ok: true, summary: `${okSummary} (cached)`, detail: "", cacheable: true } };
  }
  return { traceContent, kept, okSummary };
}

export async function replayPythonBatch(reqs: readonly ReplayRequest[]): Promise<StageOutcome[]> {
  return runGroupedReplayBatch(reqs, preparePythonReplayItem, runPythonReplayItems);
}

async function replayPythonOwner(req: ReplayRequest): Promise<StageOutcome> {
  const prep = await preparePythonReplayItem(req);
  if ("immediate" in prep) return prep.immediate;
  const key = `${path.resolve(req.ownerDir)}\0${Boolean(req.wireRoundtrip)}`;
  return new Promise<StageOutcome>((resolve) => {
    let queue = pythonReplayQueues.get(key);
    if (!queue) {
      queue = { items: [], scheduled: false };
      pythonReplayQueues.set(key, queue);
    }
    queue.items.push({ req, ...prep, resolve });
    if (!queue.scheduled) {
      queue.scheduled = true;
      setTimeout(() => {
        const active = pythonReplayQueues.get(key);
        pythonReplayQueues.delete(key);
        if (active && active.items.length > 0) {
          void runPythonReplayItems(active.items);
        }
      }, 0);
    }
  });
}

async function runToolStep(
  exe: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  signal?: AbortSignal,
): Promise<{ ok: boolean; out: string }> {
  const r = await exec(exe, args, cwd, env, undefined, signal);
  const out = `${r.stdout}${r.stderr}${r.stopped ? `\n${r.stopped}` : ""}`.trim();
  return { ok: r.status === 0 && !r.stopped, out };
}

async function lookupPythonStageCache(
  root: string,
  stage: "types" | "tests" | "action",
  dirPrefix: string,
  format: string,
  ownerDir: string,
  mode: TestProfile,
  memory: TypecheckRequest["memory"],
  fresh = false,
  extraKey?: Record<string, string>,
): Promise<{ kept: Awaited<ReturnType<typeof entry>> | undefined; cached?: StageOutcome; fp: TargetFingerprint }> {
  const fpKind = stage === "tests" ? "tests" : "types";
  const inputs = computePythonFingerprint(ownerDir, fpKind, mode);
  const fp = await fingerprintPython(ownerDir, root);
  const kept = !fresh && inputs !== undefined
    ? await (stage === "tests"
      ? withTestsTools(false, () => entry(root, stage, dirPrefix, { format, inputs, fp: JSON.stringify(fp), ...extraKey }, false))
      : entry(root, stage, dirPrefix, { format, inputs, fp: JSON.stringify(fp), ...extraKey }, false))
    : undefined;
  const hit = kept && recall<PythonStageCache>(memory, kept);
  return {
    kept,
    fp,
    ...(hit?.ok ? { cached: { ok: true, summary: hit.summary, detail: hit.detail, cacheable: true } } : {}),
  };
}

const PIP_AUDIT_VULN_RE = /Found\s+\d+\s+known\s+vulnerabilit|GHSA-[a-z0-9-]+|CVE-\d{4}-\d+|PYSEC-\d{4}-\d+/i;
const PIP_AUDIT_OFFLINE_RE = /ConnectionError|MaxRetryError|Failed to establish a new connection|Temporary failure in name resolution|NameResolutionError|offline|unreachable|timed out|could not resolve|ServiceError/i;

async function typecheckPythonOwner(req: TypecheckRequest): Promise<StageOutcome | undefined> {
  const typesMode = req.owner.stages.types;
  if (typesMode === "skip") return undefined;

  const frozen = Boolean(req.frozen);
  const skipLint = (req.owner.stages as { readonly lint?: string }).lint === "skip";
  const skipFormat = isFormatSkipped(req.owner.stages);
  const skipAudit = req.owner.stages.audit === "skip";

  const { kept, cached, fp } = await lookupPythonStageCache(
    req.root,
    "types",
    req.dirPrefix,
    "py-types-v4",
    req.ownerDir,
    "normal",
    req.memory,
    false,
    {
      typesMode,
      skipLint: String(skipLint),
      skipFormat: String(skipFormat),
      skipAudit: String(skipAudit),
      frozen: String(frozen),
    },
  );
  if (cached) return cached;

  const env = buildPythonEnv(req.ownerDir, undefined, req.root);
  const pyrightDirs = ["src", "tests", "test", "gen"].filter((d) => fs.existsSync(path.join(req.ownerDir, d)));
  const userCodeDirs = ["src", "tests", "test"].filter((d) => fs.existsSync(path.join(req.ownerDir, d)));
  const tyDirs = ["src", "tests", "test", "emulators"].filter((d) => fs.existsSync(path.join(req.ownerDir, d)));
  const ruffDirs = userCodeDirs.length ? userCodeDirs : pyrightDirs;
  const usesPyrightConfig = hasPyrightConfig(req.ownerDir);

  const runPolicyCheck = async (): Promise<{ ran: string; failure?: string }> => {
    const policy = await lintPolyglotOwner(req.ownerDir, "python");
    return {
      ran: "policy",
      ...(policy.ok ? {} : { failure: `[policy]\n${policy.issues.map((i) => `${i.file}:${i.line} [${i.rule}] ${i.message}`).join("\n")}` }),
    };
  };

  const runTypeChecker = async (): Promise<{ ran?: string; failure?: string }> => {
    if (typesMode === "ty") {
      const tyTool = resolvePythonTool("ty", req.ownerDir, req.root);
      if (!tyTool) {
        return {
          failure: '[ty]\nty is not installed (required when stages.types is "ty"). Install ty (`uv add --dev ty` or `uv tool install ty`), or set `stages.types` to `"pyright"` or `"skip"`.',
        };
      }
      const targets = tyDirs.length ? tyDirs : pyrightDirs;
      if (!targets.length) return {};
      const venvArgs = fs.existsSync(path.join(req.ownerDir, ".venv")) ? ["--python", ".venv"] : [];
      const r = await runToolStep(tyTool.exe, [...tyTool.prefix, "check", ...venvArgs, ...targets], req.ownerDir, env, req.memory.actionSignal);
      const missingTool = tyTool.viaUv && /No such file or directory|Failed to spawn|not found/i.test(r.out);
      if (missingTool) {
        return { failure: `[ty]\n${r.out || 'ty is not installed in uv environment (required when stages.types is "ty"). Install ty (`uv add --dev ty`).'}` };
      }
      return { ran: "ty", ...(r.ok ? {} : { failure: `[ty]\n${r.out}` }) };
    }

    if (typesMode === "basedpyright") {
      const bpTool = resolvePythonTool("basedpyright", req.ownerDir, req.root);
      if (!bpTool) {
        return {
          failure: '[basedpyright]\nbasedpyright is not installed (required when stages.types is "basedpyright"). Install basedpyright (`uv add --dev basedpyright`), or set `stages.types` to `"pyright"` or `"skip"`.',
        };
      }
      const args = usesPyrightConfig ? [...bpTool.prefix] : [...bpTool.prefix, ...pyrightDirs];
      if (!usesPyrightConfig && !pyrightDirs.length) return {};
      const r = await runToolStep(bpTool.exe, args, req.ownerDir, env, req.memory.actionSignal);
      const missingTool = bpTool.viaUv && /No such file or directory|Failed to spawn|not found/i.test(r.out);
      if (missingTool) {
        return { failure: `[basedpyright]\n${r.out || 'basedpyright is not installed in uv environment.'}` };
      }
      return { ran: "basedpyright", ...(r.ok ? {} : { failure: `[basedpyright]\n${r.out}` }) };
    }

    if (typesMode === "mypy") {
      const mypyTool = resolvePythonTool("mypy", req.ownerDir, req.root);
      if (!mypyTool) {
        return {
          failure: '[mypy]\nmypy is not installed (required when stages.types is "mypy"). Install mypy (`uv add --dev mypy`), or set `stages.types` to `"pyright"` or `"skip"`.',
        };
      }
      const targets = userCodeDirs.length ? userCodeDirs : pyrightDirs;
      if (!targets.length) return {};
      const r = await runToolStep(mypyTool.exe, [...mypyTool.prefix, ...targets], req.ownerDir, env, req.memory.actionSignal);
      return { ran: "mypy", ...(r.ok ? {} : { failure: `[mypy]\n${r.out}` }) };
    }

    const pyrightTool = resolvePythonTool("pyright", req.ownerDir, req.root);
    if (typesMode === "pyright" && !pyrightTool) {
      return {
        failure: '[pyright]\npyright is not installed (required when stages.types is "pyright"). Install pyright (`uv add --dev pyright` or `npm i -g pyright`), or set `stages.types` to `"skip"`.',
      };
    }
    if (!pyrightTool || (!usesPyrightConfig && !pyrightDirs.length)) return {};
    const pyrightArgs = usesPyrightConfig ? [...pyrightTool.prefix] : [...pyrightTool.prefix, ...pyrightDirs];
    const r = await runToolStep(pyrightTool.exe, pyrightArgs, req.ownerDir, env, req.memory.actionSignal);
    const missingTool = pyrightTool.viaUv && /No such file or directory|Failed to spawn|not found/i.test(r.out);
    if (missingTool) {
      if (typesMode === "pyright") {
        return {
          failure: `[pyright]\n${r.out || 'pyright is not installed in uv environment (required when stages.types is "pyright"). Install pyright (`uv add --dev pyright`) or set `stages.types` to `"skip"`.'}`,
        };
      }
      return {};
    }
    return { ran: "pyright", ...(r.ok ? {} : { failure: `[pyright]\n${r.out}` }) };
  };

  const ruffTool = !skipLint && ruffDirs.length ? resolvePythonTool("ruff", req.ownerDir, req.root) : undefined;

  const runRuffLint = async (): Promise<{ ran?: string; failure?: string }> => {
    if (skipLint || !ruffDirs.length) return {};
    if (!ruffTool) {
      return {
        failure: '[ruff]\nruff is not installed (required when stages.lint is not "skip"). Install ruff (`uv add --dev ruff` or `pip install ruff`), or set `stages.lint` to `"skip"`.',
      };
    }
    const r = await runToolStep(ruffTool.exe, [...ruffTool.prefix, "check", ...ruffDirs], req.ownerDir, env, req.memory.actionSignal);
    const missingTool = ruffTool.viaUv && /No such file or directory|Failed to spawn/i.test(r.out);
    if (missingTool) {
      return {
        failure: `[ruff]\n${r.out || 'ruff is not installed in uv environment. Install ruff (`uv add --dev ruff`) or set `stages.lint` to `"skip"`.'}`,
      };
    }
    return { ran: "ruff", ...(r.ok ? {} : { failure: `[ruff]\n${r.out}` }) };
  };

  const runRuffFormat = async (): Promise<{ ran?: string; failure?: string }> => {
    if (skipFormat || !ruffDirs.length || !ruffTool) return {};
    const r = await runToolStep(ruffTool.exe, [...ruffTool.prefix, "format", "--check", ...ruffDirs], req.ownerDir, env, req.memory.actionSignal);
    const missingTool = ruffTool.viaUv && /No such file or directory|Failed to spawn/i.test(r.out);
    if (missingTool) return {};
    return { ran: "ruff-format", ...(r.ok ? {} : { failure: `[ruff-format]\n${r.out}` }) };
  };

  const runSemgrep = async (): Promise<{ ran?: string; failure?: string }> => {
    const semgrepBin = onPath("semgrep");
    const semgrepConfig = path.join(req.ownerDir, "gen", "_vibestack.semgrep.yml");
    const srcDir = path.join(req.ownerDir, "src");
    if (!semgrepBin || !fp.extra?.semgrep || !fs.existsSync(semgrepConfig) || !fs.existsSync(srcDir)) return {};
    const r = await runToolStep(semgrepBin, ["--config", "gen/_vibestack.semgrep.yml", "--error", "src"], req.ownerDir, env, req.memory.actionSignal);
    return { ran: "semgrep", ...(r.ok ? {} : { failure: `[semgrep]\n${r.out}` }) };
  };

  const runUvLockCheck = async (): Promise<{ ran?: string; failure?: string }> => {
    if (!frozen || !fs.existsSync(path.join(req.ownerDir, "uv.lock"))) return {};
    const uvBin = onPath("uv");
    if (!uvBin) {
      return {
        ran: "uv-lock",
        failure: "[uv-lock]\nuv is not installed; cannot verify uv.lock in --frozen mode",
      };
    }
    const r = await runToolStep(uvBin, ["lock", "--check"], req.ownerDir, env, req.memory.actionSignal);
    return { ran: "uv-lock", ...(r.ok ? {} : { failure: `[uv-lock]\n${r.out}` }) };
  };

  const runPipAudit = async (): Promise<{ ran?: string; failure?: string }> => {
    if (skipAudit) return {};
    const pipAuditBin = resolvePipAuditBin(req.ownerDir, req.root);
    if (!pipAuditBin) return {};
    const r = await runToolStep(pipAuditBin, ["--local"], req.ownerDir, env, req.memory.actionSignal);
    if (r.ok) return { ran: "pip-audit" };
    if (!PIP_AUDIT_VULN_RE.test(r.out) && PIP_AUDIT_OFFLINE_RE.test(r.out)) return {};
    return { ran: "pip-audit", failure: `[pip-audit]\n${r.out}` };
  };

  const checks = await Promise.all([
    runPolicyCheck(),
    runTypeChecker(),
    runRuffLint(),
    runRuffFormat(),
    runSemgrep(),
    runUvLockCheck(),
    runPipAudit(),
  ]);

  const ran: string[] = [];
  const failures: string[] = [];
  for (const check of checks) {
    if (check.ran) ran.push(check.ran);
    if (check.failure) failures.push(check.failure);
  }

  const ok = failures.length === 0;
  const summary = ok
    ? `Python static checks passed (${ran.join(", ")})`
    : `Python static checks failed (${ran.join(", ")})`;
  const detail = failures.join("\n\n");
  if (ok && kept) {
    store(req.memory, kept, { ok, summary, detail } satisfies PythonStageCache);
  }
  return { ok, summary, detail, cacheable: ok };
}

async function runPythonTests(req: TestRequest): Promise<StageOutcome | undefined> {
  if (req.owner.stages.tests === "skip") return undefined;
  const allFiles = collectOwnerFiles(req.ownerDir);
  const testFiles = allFiles.filter((rel) => isPythonTestFile(rel));
  const genPropsPath = path.join(req.ownerDir, "gen", "test_properties.py");
  const hasGenProps = req.owner.faces.hypothesis !== false && fs.existsSync(genPropsPath);
  if (!testFiles.length && !hasGenProps) {
    return { ok: true, summary: "no Python test files found", cacheable: true };
  }
  const cmd = resolvePytestCommand(req.ownerDir, req.root);
  if (!cmd) {
    return { ok: false, summary: "pytest is not installed; cannot run Python test suite", cacheable: false };
  }
  const { kept, cached } = await lookupPythonStageCache(
    req.root,
    "tests",
    req.dirPrefix,
    "py-tests-v3",
    req.ownerDir,
    req.mode,
    req.memory,
    req.fresh,
  );
  if (cached) return cached;

  const env = buildPythonEnv(
    req.ownerDir,
    req.mode === "nightly" ? { VIBESTACK_NIGHTLY: "1" } : undefined,
    req.root,
  );
  const testTargets: string[] = [];
  if (testFiles.length) {
    for (const dirName of ["tests", "test"]) {
      if (fs.existsSync(path.join(req.ownerDir, dirName))) testTargets.push(dirName);
    }
  }
  if (hasGenProps) testTargets.push("gen/test_properties.py");
  const totalFiles = testFiles.length + (hasGenProps ? 1 : 0);
  const xdistArgs: string[] = [];
  if (totalFiles >= 2 && hasPytestXdist(req.ownerDir, req.root)) {
    const workers = req.maxWorkers && req.maxWorkers > 0
      ? String(Math.min(req.maxWorkers, totalFiles))
      : "auto";
    xdistArgs.push("-n", workers, "--dist=loadfile");
  }
  const args = [...cmd.prefix, "-q", "--no-header", ...xdistArgs, "--ignore=gen/test_replay.py", ...testTargets];
  const r = await runToolStep(cmd.exe, args, req.ownerDir, env, req.memory.actionSignal);
  const summary = r.ok ? `Python tests passed (${totalFiles} test target${totalFiles === 1 ? "" : "s"})` : "Python tests failed";
  if (r.ok && kept) {
    store(req.memory, kept, { ok: true, summary, detail: r.out } satisfies PythonStageCache);
  }
  return { ok: r.ok, summary, detail: r.out, cacheable: r.ok };
}

async function verifyPythonOwner(req: VerifyRequest): Promise<StageOutcome | undefined> {
  if (req.owner.stages.verify !== "crosshair") return undefined;
  const srcDir = path.join(req.ownerDir, "src");
  if (!fs.existsSync(srcDir)) {
    return { ok: true, summary: "no src/ directory for CrossHair verification", cacheable: true };
  }
  const crosshairTool = resolvePythonTool("crosshair", req.ownerDir, req.root);
  if (!crosshairTool) {
    return { ok: false, summary: "crosshair is not installed; install crosshair-tool to run verify", cacheable: false };
  }
  const { kept, cached } = await lookupPythonStageCache(
    req.root,
    "action",
    `py-verify:${req.dirPrefix}`,
    "py-verify-crosshair-v1",
    req.ownerDir,
    "normal",
    req.memory,
  );
  if (cached) return cached;

  const r = await runToolStep(
    crosshairTool.exe,
    [...crosshairTool.prefix, "check", "src"],
    req.ownerDir,
    buildPythonEnv(req.ownerDir, undefined, req.root),
    req.memory.actionSignal,
  );
  const summary = r.ok ? "CrossHair symbolic verification passed" : "CrossHair found a contract counterexample";
  if (r.ok && kept) {
    store(req.memory, kept, { ok: true, summary, detail: r.out } satisfies PythonStageCache);
  }
  return {
    ok: r.ok,
    summary,
    detail: r.out,
    cacheable: r.ok,
  };
}

export const pythonTarget: TargetBackend = {
  id: "python",
  label: "Python",
  mode: "native-core",
  extensions: PY_EXTENSIONS,
  manifestFiles: PY_MANIFESTS,
  lockFiles: PY_LOCKFILES,
  ignoreDirs: PY_IGNORE_DIRS,
  emitOwner: emitPythonOwner,
  replay: replayPythonOwner,
  typecheck: typecheckPythonOwner,
  runTests: runPythonTests,
  verify: verifyPythonOwner,
  fingerprint: fingerprintPython,
  fastStamps: collectPythonStamps,
  inputFingerprint: computePythonFingerprint,
  isTestFile: isPythonTestFile,
};
