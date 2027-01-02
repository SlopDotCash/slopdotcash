// Spec citation: PyPy (`pypy3 <file>` runs the named .py script) executes the named file, exactly like `python <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.py", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent pypy3", () => {
  it("acquires the script pypy3 runs", () => {
    expect([...run("pypy3 setup.py\n").included]).toEqual(["setup.py"]);
    expect([...run("pypy3 -u setup.py\n").included]).toEqual(["setup.py"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("pypy3 missing.py\n").unacquired.length).toBe(1);
    expect(run("pypy3 https://example.com/setup.py\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("pypy3 --version\n").unacquired).toEqual([]);
    expect(run("pypy3 --help\n").unacquired).toEqual([]);
  });
});
