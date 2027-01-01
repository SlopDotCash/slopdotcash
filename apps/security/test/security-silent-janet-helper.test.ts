// Spec citation: Janet (`janet <file>` runs the named Janet script, and `-l <file>` loads and executes the named file) executes the named file, exactly like `node <script>` does, executes the named file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.janet", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent janet", () => {
  it("acquires the script janet runs", () => {
    expect([...run("janet setup.janet\n").included]).toEqual(["setup.janet"]);
    expect([...run("janet -l setup.janet\n").included]).toEqual(["setup.janet"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("janet missing.janet\n").unacquired.length).toBe(1);
    expect(run("janet https://example.com/setup.janet\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("janet --version\n").unacquired).toEqual([]);
    expect(run("janet --help\n").unacquired).toEqual([]);
  });
});
