import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { rustTarget } from "../rust.ts";
import { createTempTracker, makeTestMemory, makeTestOwnerConfig } from "./_helpers.ts";

const temps = createTempTracker();
afterAll(() => temps.cleanup());

describe("rust tests under cargo-nextest", () => {
  it("runs doctests in their own cargo test --doc pass, since nextest does not run them", async () => {
    const root = temps.makeTempDir("vs-nextest-doctest-");
    const bin = path.join(root, "bin");
    fs.mkdirSync(bin, { recursive: true });
    fs.mkdirSync(path.join(root, "src"), { recursive: true });
    const log = path.join(root, "cargo.log");
    // A fake cargo (and cargo-nextest, so the nextest runner is chosen) that only
    // records its arguments: the doctest pass is what is being pinned, not cargo.
    for (const name of ["cargo", "cargo-nextest", "rustc"]) {
      fs.writeFileSync(path.join(bin, name), `#!/bin/sh\necho "${name} $@" >> ${JSON.stringify(log)}\necho "${name} 1.0.0"\n`, { mode: 0o755 });
    }
    fs.writeFileSync(path.join(root, "Cargo.toml"), '[package]\nname = "x"\nversion = "0.1.0"\nedition = "2021"\n');
    fs.writeFileSync(path.join(root, "src", "lib.rs"), "/// ```\n/// let x = 1;\n/// ```\npub fn f() {}\n");
    const prevPath = process.env.PATH;
    process.env.PATH = bin;
    try {
      const res = await rustTarget.runTests!({
        root,
        ownerDir: root,
        dirPrefix: "",
        owner: makeTestOwnerConfig("rust", "cargo", "cargo"),
        specs: [],
        mode: "normal",
        fresh: true,
        memory: makeTestMemory(root),
      });
      expect(res?.ok, res?.detail).toBe(true);
    } finally {
      if (prevPath === undefined) delete process.env.PATH;
      else process.env.PATH = prevPath;
    }
    const lines = fs.readFileSync(log, "utf8").trim().split("\n");
    expect(lines.some((line) => line.startsWith("cargo nextest run"))).toBe(true);
    expect(lines.some((line) => line.startsWith("cargo test") && line.endsWith("--doc"))).toBe(true);
  });
});
