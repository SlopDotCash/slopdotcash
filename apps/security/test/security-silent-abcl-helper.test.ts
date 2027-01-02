// Spec citation: abcl (`abcl <file>` runs the named Armed Bear Common Lisp (ABCL) script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.lisp", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent abcl", () => {
  it("acquires the script abcl runs", () => {
    expect([...run("abcl --batch --load setup.lisp\n").included]).toEqual(["setup.lisp"]);
    expect([...run("abcl --noinform --load setup.lisp\n").included]).toEqual(["setup.lisp"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("abcl --load missing.lisp\n").unacquired.length).toBe(1);
    expect(run("abcl --load https://example.com/setup.lisp\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("abcl --version\n").unacquired).toEqual([]);
    expect(run("abcl --help\n").unacquired).toEqual([]);
  });
});
