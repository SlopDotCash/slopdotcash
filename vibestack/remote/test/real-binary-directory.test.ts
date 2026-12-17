import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { realBinary } from "../machine.ts";

const savedPath = process.env.PATH;
const savedShim = process.env.VIBESTACK_SHIM_DIR;
afterEach(() => {
  process.env.PATH = savedPath;
  if (savedShim === undefined) delete process.env.VIBESTACK_SHIM_DIR;
  else process.env.VIBESTACK_SHIM_DIR = savedShim;
});

describe("realBinary", () => {
  it("skips a directory named like the tool and finds the regular file", () => {
    const first = fs.mkdtempSync(path.join(os.tmpdir(), "vibe-bin-a-"));
    const second = fs.mkdtempSync(path.join(os.tmpdir(), "vibe-bin-b-"));
    fs.mkdirSync(path.join(first, "mytool"));
    const real = path.join(second, "mytool");
    fs.writeFileSync(real, "#!/bin/sh\n", { mode: 0o755 });
    delete process.env.VIBESTACK_SHIM_DIR;
    process.env.PATH = [first, second].join(path.delimiter);
    expect(realBinary("mytool")).toBe(real);
  });
});
