// Spec citation: chibi-scheme and gsi (Gambit) each execute the named script file exactly like `node <script>` does, and Chez Scheme (scheme/chezscheme/petite) does the same for `--script`/`--program`/`--load <file>`, so an install script invoking one runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.scm", text: "(display 1)\n" },
  { path: "setup.ss", text: "(display 1)\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent chibi-scheme gsi chez", () => {
  it("acquires the script each interpreter executes", () => {
    expect([...run("chibi-scheme setup.scm\n").included]).toEqual(["setup.scm"]);
    expect([...run("chibi-scheme -q -l setup.scm\n").included]).toEqual(["setup.scm"]);
    expect([...run("gsi setup.scm\n").included]).toEqual(["setup.scm"]);
    expect([...run("gsi -i setup.scm\n").included]).toEqual(["setup.scm"]);
    expect([...run("scheme --script setup.ss\n").included]).toEqual(["setup.ss"]);
    expect([...run("chezscheme --program setup.ss\n").included]).toEqual(["setup.ss"]);
    expect([...run("petite -q --load setup.ss\n").included]).toEqual(["setup.ss"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("chibi-scheme missing.scm\n").unacquired.length).toBe(1);
    expect(run("chibi-scheme -l missing.scm\n").unacquired.length).toBe(1);
    expect(run("gsi missing.scm\n").unacquired.length).toBe(1);
    expect(run("scheme --script missing.ss\n").unacquired.length).toBe(1);
    expect(run("chezscheme --load missing.ss\n").unacquired.length).toBe(1);
  });
  it("still admits version probes and inline code", () => {
    expect(run("chibi-scheme -V\n").unacquired).toEqual([]);
    expect(run("chibi-scheme -e 'x'\n").unacquired).toEqual([]);
    expect(run("gsi -e 'x'\n").unacquired).toEqual([]);
    expect(run("scheme --version\n").unacquired).toEqual([]);
    expect(run("chezscheme --help\n").unacquired).toEqual([]);
  });
});
