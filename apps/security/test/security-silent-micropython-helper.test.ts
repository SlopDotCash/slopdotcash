// Spec citation: micropython (`micropython <file>` runs the named MicroPython script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.py", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent micropython", () => {
  it("acquires the script micropython runs", () => {
    expect([...run("micropython setup.py\n").included]).toEqual(["setup.py"]);
    expect([...run("micropython setup.py\n").included]).toEqual(["setup.py"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("micropython missing.py\n").unacquired.length).toBe(1);
    expect(run("micropython https://example.com/setup.py\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("micropython --version\n").unacquired).toEqual([]);
    expect(run("micropython --help\n").unacquired).toEqual([]);
  });
});
