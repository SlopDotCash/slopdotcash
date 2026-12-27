import { mkdir, mkdtemp, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("local Solana validator readonly mounts", () => {
  it("refuses a mount symlink resolving to the root or a comma path", async () => {
    const mod = (await import(
      "../../../scripts/local-solana-validator.mjs" as string
    )) as any;
    const dir = await mkdtemp(join(tmpdir(), "validator-mount-"));
    const rootLink = join(dir, "root-link");
    await symlink("/", rootLink);
    const commaDir = join(dir, "with,comma");
    await mkdir(commaDir);
    const commaLink = join(dir, "comma-link");
    await symlink(commaDir, commaLink);
    const plain = join(dir, "plain");
    await mkdir(plain);
    // A bogus runtime fails after mount validation, so reaching that error
    // proves the mount was accepted without needing a container engine.
    const attempt = (readonlyMounts: string[]) =>
      mod.startLocalSolanaValidator({
        args: ["--rpc-port", "8899", "--ledger", join(dir, "ledger")],
        rpcPort: 8899,
        runtime: "bogus-runtime",
        readonlyMounts,
      });
    await expect(attempt([rootLink])).rejects.toThrow(
      "Declare an absolute fixture file or directory mount",
    );
    await expect(attempt([commaLink])).rejects.toThrow(
      "Declare an absolute fixture file or directory mount",
    );
    await expect(attempt(["/"])).rejects.toThrow(
      "Declare an absolute fixture file or directory mount",
    );
    await expect(attempt([plain])).rejects.toThrow(
      "Select docker or podman for the local Solana container",
    );
  });
});
