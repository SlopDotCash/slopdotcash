import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { testInputs, testReceipt } from "vibestack/util";
import { defineCommand } from "../runner.ts";

interface TestFingerprint {
  readonly package: string;
  readonly fingerprint: string;
  readonly reads: readonly string[];
  readonly key: string;
  readonly receipt: string;
}

type Declared = { readonly kind: "reads"; readonly paths: readonly string[] } | { readonly kind: "invalid"; readonly message: string };

function declaredReads(rootDir: string, packageDir: string, manifest: unknown): Declared {
  const reads = typeof manifest === "object" && manifest !== null && "testReads" in manifest ? manifest.testReads : [];
  if (!Array.isArray(reads) || !reads.every((entry): entry is string => typeof entry === "string"))
    return { kind: "invalid", message: `${packageDir}/package.json: testReads must be a list of repository paths.` };
  const missing = reads.filter((entry) => path.isAbsolute(entry) || entry.split("/").includes("..") || !fs.existsSync(path.join(rootDir, entry)));
  if (missing.length) return { kind: "invalid", message: `${packageDir}/package.json: testReads names no file or directory of the repository: ${missing.join(", ")}.` };
  return { kind: "reads", paths: [...new Set(reads)].sort() };
}

export function hashReads(rootDir: string, reads: readonly string[]): string {
  const hash = createHash("sha256");
  for (const read of reads) {
    const listed = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", read], { cwd: rootDir, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
    const files = [...new Set(listed.split("\0").filter(Boolean))].sort();
    const named = path.posix.normalize(read);
    if (!files.includes(named) && fs.statSync(path.join(rootDir, named), { throwIfNoEntry: false })?.isFile()) files.push(named);
    hash.update(`${read}\0${String(files.length)}\0`);
    for (const file of files) {
      const at = path.join(rootDir, file);
      if (!fs.statSync(at, { throwIfNoEntry: false })?.isFile()) continue;
      const bytes = fs.readFileSync(at);
      hash.update(`${file}\0${String(bytes.length)}\0`).update(bytes);
    }
  }
  return hash.digest("hex");
}

export const testFingerprintCommand = defineCommand({
  name: "test-fingerprint",
  summary: "Print the fingerprint of what a package's tests read, and the key that also covers its declared testReads",
  usage: "pnpm cli test-fingerprint <package directory> [--json]",
  run: ({ positionals }, ctx) => {
    const [dir] = positionals;
    if (dir === undefined || positionals.length !== 1) return { ok: false, message: "Name one package directory, such as apps/points or .", exitCode: 2 };
    const root = path.resolve(ctx.rootDir, dir);
    const manifestPath = path.join(root, "package.json");
    if (!fs.existsSync(manifestPath)) return { ok: false, message: `${dir} has no package.json.`, exitCode: 2 };
    const packageDir = path.relative(ctx.rootDir, root) || ".";
    const declared = declaredReads(ctx.rootDir, packageDir, JSON.parse(fs.readFileSync(manifestPath, "utf8")) as unknown);
    if (declared.kind === "invalid") return { ok: false, message: declared.message, exitCode: 2 };
    const fingerprint = testInputs(root);
    if (fingerprint === undefined) return { ok: false, message: `${packageDir} has no test fingerprint: install Quint's evaluator, and depend on workspace packages by workspace: rather than link:.` };
    const key = declared.paths.length ? createHash("sha256").update(`${fingerprint}\0${hashReads(ctx.rootDir, declared.paths)}`).digest("hex") : fingerprint;
    const data: TestFingerprint = { package: packageDir, fingerprint, reads: declared.paths, key, receipt: path.relative(ctx.rootDir, testReceipt(root)) };
    return { ok: true, data, lines: [`${data.package} ${data.key}`] };
  },
});
