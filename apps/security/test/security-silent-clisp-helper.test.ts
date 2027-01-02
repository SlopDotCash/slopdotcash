// Spec citation: clisp (`clisp <file>` runs the named Common Lisp (CLISP) script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.lisp", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent clisp", () => {
  it("acquires the script clisp runs", () => {
    expect([...run("clisp setup.lisp\n").included]).toEqual(["setup.lisp"]);
    expect([...run("clisp -q setup.lisp\n").included]).toEqual(["setup.lisp"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("clisp missing.lisp\n").unacquired.length).toBe(1);
    expect(run("clisp https://example.com/setup.lisp\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("clisp --version\n").unacquired).toEqual([]);
    expect(run("clisp --help\n").unacquired).toEqual([]);
  });
});
