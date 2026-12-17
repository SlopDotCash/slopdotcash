import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { statusCommand } from "../src/commands/status.ts";
describe("status unknown exit", () => {
  it("an unknown workspace package is a usage error", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "status-unknown-"));
    fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root" }));
    fs.mkdirSync(path.join(root, "apps", "a"), { recursive: true });
    fs.writeFileSync(path.join(root, "apps", "a", "package.json"), JSON.stringify({ name: "a", scripts: {} }));
    const result = statusCommand.run({ flags: { package: "nope" }, positionals: [] } as never, { rootDir: root, cwd: root, json: false } as never);
    expect(result.ok).toBe(false);
    expect(result.exitCode).toBe(2);
  });
});
