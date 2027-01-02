import { mkdtempSync, mkdirSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("local solana validator mounts", () => {
  it("refuses a repeated mount target and a source that resolves through a comma", async () => {
    const mod = (await import("../../../scripts/local-solana-validator.mjs" as string)) as any;
    const root = mkdtempSync(join(tmpdir(), "slop-validator-mounts-"));
    const fixture = join(root, "fixture");
    mkdirSync(fixture);
    const commaDir = join(root, "with,comma");
    mkdirSync(commaDir);
    const link = join(root, "link");
    symlinkSync(commaDir, link);
    const args = ["--rpc-port", "18899", "--ledger", join(root, "ledger")];
    await expect(
      mod.startLocalSolanaValidator({ args, rpcPort: 18899, readonlyMounts: [fixture, fixture] }),
    ).rejects.toThrow("absolute fixture");
    await expect(
      mod.startLocalSolanaValidator({ args, rpcPort: 18899, readonlyMounts: [link] }),
    ).rejects.toThrow("absolute fixture");
  });
});
