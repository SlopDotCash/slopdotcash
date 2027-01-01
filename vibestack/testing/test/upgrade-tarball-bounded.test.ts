import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchAndExtractReleasePackage } from "../../upgrade.ts";

const MIB = 1024 * 1024;
const SPEC = "https://releases.example.test/vibestack.tgz";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("release tarball download bound", () => {
  it("refuses an oversize archive without buffering it whole", async () => {
    let pulls = 0;
    let wasCancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        if (pulls > 80) {
          controller.close();
          return;
        }
        controller.enqueue(new Uint8Array(MIB).fill(97));
      },
      cancel() {
        wasCancelled = true;
      },
    });
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      status: 200,
      body,
      // On develop the whole body is buffered through arrayBuffer() first.
      arrayBuffer: async () => new ArrayBuffer(80 * MIB),
    }));
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-upgrade-test-"));
    try {
      await expect(fetchAndExtractReleasePackage(root, SPEC)).rejects.toThrow(/archive exceeds/);
      expect(wasCancelled).toBe(true);
      expect(pulls).toBeLessThanOrEqual(67);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("still downloads and extracts a small legitimate tarball", async () => {
    const stage = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-tarball-stage-"));
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-upgrade-test-"));
    try {
      fs.mkdirSync(path.join(stage, "package"));
      fs.writeFileSync(path.join(stage, "package", "package.json"), JSON.stringify({ name: "vibestack", version: "9.9.9" }));
      const tgz = path.join(stage, "vibestack.tgz");
      execFileSync("tar", ["-czf", tgz, "-C", stage, "package"]);
      const bytes = fs.readFileSync(tgz);
      vi.stubGlobal("fetch", async () => ({
        ok: true,
        status: 200,
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new Uint8Array(bytes));
            controller.close();
          },
        }),
      }));
      const fetched = await fetchAndExtractReleasePackage(root, SPEC);
      expect(fetched.dir).toBeDefined();
      expect(JSON.parse(fs.readFileSync(path.join(fetched.dir as string, "package.json"), "utf8")).version).toBe("9.9.9");
      if (fetched.tempDir) fs.rmSync(fetched.tempDir, { recursive: true, force: true });
    } finally {
      fs.rmSync(stage, { recursive: true, force: true });
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
