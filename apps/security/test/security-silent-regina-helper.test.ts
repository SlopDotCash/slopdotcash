// Spec citation: regina (`regina <file>` runs the named Regina Rexx script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.rexx", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent regina", () => {
  it("acquires the script regina runs", () => {
    expect([...run("regina setup.rexx\n").included]).toEqual(["setup.rexx"]);
    expect([...run("regina ./setup.rexx\n").included]).toEqual(["setup.rexx"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("regina missing.rexx\n").unacquired.length).toBe(1);
    expect(run("regina https://example.com/setup.rexx\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("regina --version\n").unacquired).toEqual([]);
    expect(run("regina --help\n").unacquired).toEqual([]);
  });
});
