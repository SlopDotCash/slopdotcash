import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { computeContractHash, loadManifest, resolveManifestStatus, saveManifest } from "../index.ts";

const cleanupDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  cleanupDirs.push(dir);
  return dir;
}

function makeEntry(contractHash: string, extra?: Record<string, unknown>) {
  return {
    service: "stripe",
    kind: "http" as const,
    provider: "vibestack-custom" as const,
    baseUrlEnv: "STRIPE_BASE_URL",
    files: ["emulators/stripe.ts"],
    status: "verified" as const,
    contractHash,
    ...extra,
  };
}

afterEach(() => {
  while (cleanupDirs.length > 0) {
    fs.rmSync(cleanupDirs.pop()!, { recursive: true, force: true });
  }
});

describe("emulate/registry path and file safety", () => {
  it("rejects trailing separators, dot segments, intermediate missing traversal, directories, devices, and broken symlinks across manifest helpers", () => {
    const root = makeTempDir("vs-reg-manifest-");
    const emuDir = path.join(root, "emulators");
    fs.mkdirSync(emuDir, { recursive: true });
    fs.writeFileSync(path.join(emuDir, "stripe.ts"), "export const ok = true;\n", "utf8");

    for (const badPath of ["", "   ", "emulators/manifest.json/", "emulators/manifest.json\\", ".", "emulators/.", "emulators/.."]) {
      expect(() => loadManifest(root, badPath), badPath).toThrow(/manifest path/i);
    }
    expect(() => loadManifest(root, "emulators")).toThrow(/regular file/i);

    const sampleManifest = { version: 1 as const, entries: [makeEntry(computeContractHash(root, ["emulators/stripe.ts"]))] };
    expect(() => saveManifest(root, sampleManifest, "emulators/manifest.json/")).toThrow(/manifest path/i);
    expect(() => saveManifest(root, sampleManifest, "emulators")).toThrow(/regular file/i);

    saveManifest(root, sampleManifest);
    expect(loadManifest(root).entries).toHaveLength(1);
    expect(loadManifest(root, "emulators/../emulators/manifest.json").entries).toHaveLength(1);
    expect(loadManifest(root, "./emulators/./manifest.json").entries).toHaveLength(1);
    expect(loadManifest(root, "missing/../emulators/manifest.json").entries).toHaveLength(0);

    for (const badExisting of ["emulators/manifest.json/", "emulators/manifest.json//", "emulators/manifest.json/.", "emulators/manifest.json/.."]) {
      expect(() => loadManifest(root, badExisting), badExisting).toThrow(/manifest path|regular file/i);
      expect(() => resolveManifestStatus(root, sampleManifest, badExisting), badExisting).toThrow(/manifest path|regular file/i);
    }
    expect(() => resolveManifestStatus(root, sampleManifest, "emulators")).toThrow(/regular file/i);

    const trailingSpaceRel = "emulators/manifest.json ";
    saveManifest(root, sampleManifest, trailingSpaceRel);
    expect(loadManifest(root, trailingSpaceRel).entries).toHaveLength(1);
    expect(resolveManifestStatus(root, sampleManifest, trailingSpaceRel).exists).toBe(true);

    fs.symlinkSync(path.join(emuDir, "manifest.json"), path.join(root, "link-manifest.json"));
    expect(loadManifest(root, "link-manifest.json").entries).toHaveLength(1);
    expect(() => loadManifest(root, "link-manifest.json/")).toThrow(/manifest path|regular file/i);

    fs.symlinkSync(emuDir, path.join(root, "dir-link"));
    expect(() => loadManifest(root, "dir-link")).toThrow(/regular file/i);
    expect(() => loadManifest(root, "dir-link/")).toThrow(/manifest path|regular file/i);

    fs.symlinkSync(path.join(root, "does-not-exist.json"), path.join(root, "broken-manifest.json"));
    expect(() => loadManifest(root, "broken-manifest.json")).toThrow(/broken symbolic link/i);
    expect(() => resolveManifestStatus(root, sampleManifest, "broken-manifest.json")).toThrow(/broken symbolic link/i);

    if (fs.existsSync("/dev/null")) {
      expect(() => loadManifest(root, "/dev/null")).toThrow(/regular file/i);
      expect(() => resolveManifestStatus(root, sampleManifest, "/dev/null")).toThrow(/regular file/i);
    }
  });

  it("opens manifest and contract paths with O_NONBLOCK so FIFOs do not hang loadManifest or computeContractHash", () => {
    if (process.platform === "win32") return;
    const root = makeTempDir("vs-reg-fifo-");
    execFileSync("mkfifo", [path.join(root, "fifo-manifest.json"), path.join(root, "fifo-contract.ts")]);

    const registryUrl = new URL("../registry.ts", import.meta.url).href;
    const script = [
      `import { computeContractHash, loadManifest, resolveManifestStatus } from ${JSON.stringify(registryUrl)};`,
      `const root = ${JSON.stringify(root)};`,
      "let rejected = false;",
      "try { loadManifest(root, 'fifo-manifest.json'); } catch (err) { rejected = /regular file/i.test(String(err)); }",
      "if (!rejected) process.exit(3);",
      "const hash = computeContractHash(root, ['fifo-contract.ts']);",
      "const status = resolveManifestStatus(root, {",
      "  version: 1,",
      "  entries: [{ service: 'svc', kind: 'http', provider: 'vibestack-custom', baseUrlEnv: 'SVC_URL', files: ['fifo-contract.ts'], status: 'verified', contractHash: hash }],",
      "});",
      "if (!status.entries[0]?.missingFiles.includes('fifo-contract.ts')) process.exit(4);",
      "process.exit(0);",
    ].join("\n");

    const res = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
      timeout: 800,
      killSignal: "SIGKILL",
      encoding: "utf8",
    });
    expect(res.signal).toBeNull();
    expect(res.status).toBe(0);
  });

  it("allows in-root ..-prefixed contract filenames while rejecting intermediate directory symlinks escaping root and trailing-slash contract entries", () => {
    const root = makeTempDir("vs-reg-contract-");
    const outsideParent = makeTempDir("vs-reg-outside-");
    const outsideSub = path.join(outsideParent, "nested");
    fs.mkdirSync(outsideSub, { recursive: true });
    fs.writeFileSync(path.join(outsideParent, "secret.txt"), "secret", "utf8");

    fs.writeFileSync(path.join(root, "..contract.ts"), "export const a = 1;\n", "utf8");
    fs.mkdirSync(path.join(root, "..fixtures"), { recursive: true });
    fs.writeFileSync(path.join(root, "..fixtures", "api.ts"), "export const b = 2;\n", "utf8");
    expect(computeContractHash(root, ["..contract.ts", "..fixtures/api.ts"])).toMatch(/^[0-9a-f]{64}$/);

    fs.mkdirSync(path.join(root, "emulators"), { recursive: true });
    fs.writeFileSync(path.join(root, "emulators", "stripe.ts"), "export const s = 1;\n", "utf8");
    expect(() => computeContractHash(root, ["emulators/stripe.ts/"])).toThrow(/contract file/i);
    expect(() => computeContractHash(root, [""])).toThrow(/contract file/i);

    fs.symlinkSync(outsideSub, path.join(root, "emulators", "outlink"));
    expect(() => computeContractHash(root, ["emulators/outlink/nonexistent.ts"])).toThrow(/escapes project root via symlink/i);
    expect(() => computeContractHash(root, ["emulators/outlink/../secret.txt"])).toThrow(/escapes project root via symlink/i);
  });

  it("rejects protocol-relative, backslash, full-URL, and control-character healthPath values in loadManifest", () => {
    const root = makeTempDir("vs-reg-health-");
    const manifestFile = path.join(root, "emulators", "manifest.json");
    fs.mkdirSync(path.dirname(manifestFile), { recursive: true });

    for (const badHealthPath of ["//evil.example/health", "///evil.example/health", "/\\evil.example/health", "\\evil.example/health", "https://evil.example/health", "http://127.0.0.1:9999/health", "/health\r\nX-Injected: 1", "/health extra"]) {
      fs.writeFileSync(manifestFile, JSON.stringify({ version: 1, entries: [makeEntry("deadbeef", { status: "unverified", healthPath: badHealthPath })] }), "utf8");
      expect(() => loadManifest(root), badHealthPath).toThrow(/healthPath/i);
    }

    fs.writeFileSync(manifestFile, JSON.stringify({ version: 1, entries: [makeEntry("deadbeef", { status: "unverified", healthPath: "healthz?probe=1" })] }), "utf8");
    expect(loadManifest(root).entries[0]?.healthPath).toBe("/healthz?probe=1");
  });
});
