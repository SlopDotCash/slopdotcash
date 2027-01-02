// Spec citation: swift (`swift <file>` runs the named Swift script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.swift", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent swift", () => {
  it("acquires the script swift runs", () => {
    expect([...run("swift setup.swift\n").included]).toEqual(["setup.swift"]);
    expect([...run("swift -O setup.swift\n").included]).toEqual(["setup.swift"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("swift missing.swift\n").unacquired.length).toBe(1);
    expect(run("swift https://example.com/setup.swift\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("swift --version\n").unacquired).toEqual([]);
    expect(run("swift --help\n").unacquired).toEqual([]);
  });
});
