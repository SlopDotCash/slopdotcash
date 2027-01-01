// Spec citation: Gforth executes each positional file argument and MIT Scheme loads the file named by `--load <file>` (or `--load=<file>`), exactly like `node <script>` does, so an install script invoking one runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.fs", text: "1 . cr\n" },
  { path: "setup.scm", text: "(display 1)\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent gforth mit-scheme", () => {
  it("acquires the script each interpreter executes", () => {
    expect([...run("gforth setup.fs\n").included]).toEqual(["setup.fs"]);
    expect([...run("gforth -- setup.fs\n").included]).toEqual(["setup.fs"]);
    expect([...run("mit-scheme --load setup.scm\n").included]).toEqual(["setup.scm"]);
    expect([...run("mit-scheme --quiet --load=setup.scm\n").included]).toEqual(["setup.scm"]);
    expect([...run("mit-scheme --batch-mode --load setup.scm\n").included]).toEqual(["setup.scm"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("gforth missing.fs\n").unacquired.length).toBe(1);
    expect(run("mit-scheme --load missing.scm\n").unacquired.length).toBe(1);
    expect(run("mit-scheme --load=https://example.com/setup.scm\n").unacquired.length).toBe(1);
  });
  it("still admits version probes and inline code", () => {
    expect(run("gforth --version\n").unacquired).toEqual([]);
    expect(run("gforth -e '1 . cr'\n").unacquired).toEqual([]);
    expect(run("mit-scheme --eval '(display 1)'\n").unacquired).toEqual([]);
  });
});
