// spec/operations/release.md, "Workers publish before the static site, each only when its own release variable is enabled"
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { tableOwners, undeclaredTable } from "../src/release/publish/tables.vibe";

describe("table ownership", () => {
  it("two apps declaring one table in different cases collide", async () => {
    const root = await mkdtemp(join(tmpdir(), "slop-table-case-"));
    try {
      for (const [app, table] of [["alpha", "Users"], ["beta", "users"]] as const) {
        const directory = join(root, "apps", app, "src");
        await mkdir(directory, { recursive: true });
        await writeFile(join(directory, "tables.ts"), `export const writes = [${JSON.stringify(table)}];\n`);
      }
      await expect(Effect.runPromise(Effect.provide(tableOwners(root), NodeServices.layer))).rejects.toThrow(/declared by both alpha and beta/u);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("a declared or internal table in another case is not stray", () => {
    const owners = new Map([["Users", "alpha"]]);
    expect(undeclaredTable(owners, ["users", "D1_MIGRATIONS", "SQLITE_SEQUENCE", "_CF_KV"])).toBeUndefined();
    expect(undeclaredTable(owners, ["Orders"])).toBe("Orders");
  });
});
