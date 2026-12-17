import fs from "node:fs";
import path from "node:path";
import { testInputs, testReceipt } from "vibestack/util";
import { defineCommand } from "../runner.ts";

interface TestFingerprint {
  readonly package: string;
  readonly fingerprint: string;
  readonly receipt: string;
}

function safeStat(target: string): fs.Stats | undefined {
  try {
    return fs.statSync(target, { throwIfNoEntry: false });
  } catch {
    return undefined;
  }
}

function safeLstat(target: string): fs.Stats | undefined {
  try {
    return fs.lstatSync(target, { throwIfNoEntry: false });
  } catch {
    return undefined;
  }
}

function safeRealpath(target: string): string | undefined {
  try {
    return fs.realpathSync(target);
  } catch {
    return undefined;
  }
}

function isWithin(base: string, target: string): boolean {
  const rel = path.relative(base, target);
  return rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

function canonicalTarget(target: string): string | undefined {
  let current = path.resolve(target);
  for (let depth = 0; depth < 40; depth += 1) {
    const direct = safeRealpath(current);
    if (direct !== undefined) return direct;
    let probe = current;
    const suffix: string[] = [];
    for (;;) {
      const lstat = safeLstat(probe);
      if (lstat?.isSymbolicLink()) {
        let linkTarget: string;
        try {
          linkTarget = fs.readlinkSync(probe);
        } catch {
          return undefined;
        }
        const nextBase = path.resolve(path.dirname(probe), linkTarget);
        current = suffix.length > 0 ? path.join(nextBase, ...[...suffix].reverse()) : nextBase;
        break;
      }
      const realProbe = safeRealpath(probe);
      if (realProbe !== undefined) {
        return suffix.length > 0 ? path.join(realProbe, ...[...suffix].reverse()) : realProbe;
      }
      const parent = path.dirname(probe);
      if (parent === probe) return current;
      suffix.push(path.basename(probe));
      probe = parent;
    }
  }
  return undefined;
}

export const testFingerprintCommand = defineCommand({
  name: "test-fingerprint",
  summary: "Print the fingerprint of what a package's tests read, its declared testReads included",
  usage: "pnpm cli test-fingerprint <package directory> [--json]",
  run: ({ positionals }, ctx) => {
    const [rawDir] = positionals;
    const dir = rawDir?.trim();
    if (!dir || positionals.length !== 1) {
      return { ok: false, message: "Name one package directory, such as apps/points or .", exitCode: 2 };
    }
    const resolvedRootDir = path.resolve(ctx.rootDir);
    const realRootDir = safeRealpath(resolvedRootDir) ?? resolvedRootDir;
    const candidate = path.resolve(ctx.cwd, dir);
    const canonical = canonicalTarget(candidate);
    if (canonical === undefined) {
      return { ok: false, message: `${dir} has no package.json.`, exitCode: 2 };
    }
    if (!isWithin(realRootDir, canonical)) {
      return { ok: false, message: `${dir} is outside the repository.`, exitCode: 2 };
    }
    const dirStat = safeStat(candidate);
    if (!dirStat) {
      return { ok: false, message: `${dir} has no package.json.`, exitCode: 2 };
    }
    if (!dirStat.isDirectory()) {
      return { ok: false, message: `${dir} is not a package directory.`, exitCode: 2 };
    }
    const root = canonical;
    const manifestPath = path.join(root, "package.json");
    const realManifestPath = canonicalTarget(manifestPath);
    if (realManifestPath !== undefined && !isWithin(realRootDir, realManifestPath)) {
      const displayManifest = dir === "." ? "package.json" : `${dir}/package.json`;
      return { ok: false, message: `${displayManifest} is outside the repository.`, exitCode: 2 };
    }
    const manifestStat = safeStat(manifestPath);
    if (!manifestStat?.isFile() || realManifestPath === undefined) {
      return { ok: false, message: `${dir} has no package.json.`, exitCode: 2 };
    }
    const packageDir = path.relative(realRootDir, root).split(path.sep).join("/") || ".";
    const manifestRel = packageDir === "." ? "package.json" : `${packageDir}/package.json`;
    let parsedManifest: unknown;
    try {
      const manifestText = fs.readFileSync(realManifestPath, "utf8");
      parsedManifest = JSON.parse(manifestText.startsWith("\uFEFF") ? manifestText.slice(1) : manifestText);
    } catch (error: unknown) {
      return {
        ok: false,
        message: `${manifestRel}: invalid JSON (${error instanceof Error ? error.message : String(error)}).`,
        exitCode: 1,
      };
    }
    if (typeof parsedManifest !== "object" || parsedManifest === null || Array.isArray(parsedManifest)) {
      return { ok: false, message: `${manifestRel}: package.json must contain a JSON object.`, exitCode: 1 };
    }
    const fingerprint = testInputs(root);
    if (fingerprint === undefined) {
      return {
        ok: false,
        message: `${packageDir} has no test fingerprint: install Quint's evaluator, and depend on workspace packages by workspace: rather than link:.`,
      };
    }
    const data: TestFingerprint = {
      package: packageDir,
      fingerprint,
      receipt: path.relative(realRootDir, testReceipt(root)).split(path.sep).join("/"),
    };
    return { ok: true, data, lines: [`${data.package} ${data.fingerprint}`] };
  },
});
