import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { onPath } from "../../run.ts";

const oldPath = process.env.PATH;
const oldCwd = process.cwd();
afterEach(() => { process.env.PATH = oldPath; process.chdir(oldCwd); });

describe("onPath", () => {
  it("reads an empty PATH entry as the current directory", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-path-"));
    const tool = path.join(dir, "vibestack-fixture-tool");
    fs.writeFileSync(tool, "#!/bin/sh\n", { mode: 0o755 });
    process.chdir(dir);
    process.env.PATH = `${path.delimiter}/usr/bin`;
    expect(onPath("vibestack-fixture-tool")).toBe(path.join(".", "vibestack-fixture-tool"));
    process.env.PATH = "/usr/bin";
    expect(onPath("vibestack-fixture-tool")).toBeUndefined();
  });
});
