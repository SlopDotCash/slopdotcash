import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { providerFor } from "../provider.ts";
import { fakeTools, registerCleanup, write } from "./helpers.ts";

registerCleanup();

const worktree = { path: "/w", gitDir: "/w/.git", commonDir: "/w/.git", repoKey: "r", key: "k1", origin: null };
const want = { worktree, memoryBytes: 1024 ** 3, cpus: 2, pinned: null };

function pool(boxes: Array<{ name: string; host: string }>) {
  return providerFor({ defaultProvider: "pool", providers: { pool: { kind: "ssh", boxes } }, homeFiles: [], onUnavailable: "fail" }, null);
}

async function withFakeSsh(body: string, run: (cache: string) => Promise<void>) {
  const { cache, bin, script } = fakeTools();
  script("ssh", body);
  vi.stubEnv("XDG_CACHE_HOME", cache);
  vi.stubEnv("PATH", `${bin}:${process.env.PATH}`);
  try {
    await run(cache);
  } finally {
    vi.unstubAllEnvs();
  }
}

const byHost = `case "$*" in
  *dead*) exit 255 ;;
  *empty*) exit 0 ;;
  *garbage*) echo garbage ;;
  *small*) echo 1000 ;;
  *) echo 2000 ;;
esac`;

describe("ssh pool provider", () => {
  it("existing() reports none for a fresh worktree and writes no assignment", async () => {
    await withFakeSsh(byHost, async (cache) => {
      const provider = pool([{ name: "alive", host: "alive.test" }]);
      expect(await provider.existing(want, false)).toEqual({ kind: "none" });
      expect(fs.existsSync(path.join(cache, "vibestack/remote/assign/k1.json"))).toBe(false);
    });
  });

  it("existing() reports none for a dead assigned or pinned box, and the box when it answers", async () => {
    await withFakeSsh(byHost, async (cache) => {
      write(cache, "vibestack/remote/assign/k1.json", JSON.stringify({ box: "dead" }));
      const provider = pool([{ name: "dead", host: "dead.test" }, { name: "alive", host: "alive.test" }]);
      expect(await provider.existing(want, false)).toEqual({ kind: "none" });
      expect(await provider.existing({ ...want, pinned: "dead" }, false)).toEqual({ kind: "none" });
      const found = await provider.existing({ ...want, pinned: "alive" }, false);
      expect(found.kind === "box" && found.box.name).toBe("alive");
      // Probing only: the recorded assignment is left as it was.
      expect(JSON.parse(fs.readFileSync(path.join(cache, "vibestack/remote/assign/k1.json"), "utf8"))).toEqual({ box: "dead" });
    });
  });

  it("acquire() refuses when no box answers and writes no assignment", async () => {
    await withFakeSsh(byHost, async (cache) => {
      const provider = pool([{ name: "dead1", host: "dead1.test" }, { name: "dead2", host: "dead2.test" }]);
      await expect(provider.acquire(want)).rejects.toThrow(/no reachable box/);
      expect(fs.existsSync(path.join(cache, "vibestack/remote/assign/k1.json"))).toBe(false);
    });
  });

  it("acquire() fails over from a dead assigned box and rewrites the assignment", async () => {
    await withFakeSsh(byHost, async (cache) => {
      write(cache, "vibestack/remote/assign/k1.json", JSON.stringify({ box: "dead" }));
      const provider = pool([{ name: "dead", host: "dead.test" }, { name: "alive", host: "alive.test" }]);
      expect((await provider.acquire(want)).name).toBe("alive");
      expect(JSON.parse(fs.readFileSync(path.join(cache, "vibestack/remote/assign/k1.json"), "utf8"))).toEqual({ box: "alive" });
    });
  });

  it("recover() fails over from the failed box instead of returning it", async () => {
    await withFakeSsh(byHost, async (cache) => {
      write(cache, "vibestack/remote/assign/k1.json", JSON.stringify({ box: "dead" }));
      const provider = pool([{ name: "dead", host: "dead.test" }, { name: "alive", host: "alive.test" }]);
      const failed = { name: "dead", ssh: { host: "dead.test", port: null, user: null, identityFile: null, hostKeyAlias: null, knownHostsFile: null } };
      expect((await provider.recover(want, failed)).name).toBe("alive");
      expect(JSON.parse(fs.readFileSync(path.join(cache, "vibestack/remote/assign/k1.json"), "utf8"))).toEqual({ box: "alive" });
    });
  });

  it("empty or garbage memory answers are unreachable, never selected", async () => {
    await withFakeSsh(byHost, async () => {
      const provider = pool([{ name: "empty", host: "empty.test" }, { name: "garbage", host: "garbage.test" }, { name: "small", host: "small.test" }]);
      expect((await provider.list()).map((box) => box.state)).toEqual(["unreachable", "unreachable", "reachable"]);
      expect((await provider.acquire(want)).name).toBe("small");
    });
  });
});
