// Spec citation: F# Interactive (`fsharpi <file>` runs the named .fsx script, and `--exec <file>` runs it and exits) executes the named file, exactly like `node <script>` does, executes the named file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.fsx", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent fsharpi", () => {
  it("acquires the script fsharpi runs", () => {
    expect([...run("fsharpi setup.fsx\n").included]).toEqual(["setup.fsx"]);
    expect([...run("fsharpi --exec setup.fsx\n").included]).toEqual(["setup.fsx"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("fsharpi missing.fsx\n").unacquired.length).toBe(1);
    expect(run("fsharpi https://example.com/setup.fsx\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("fsharpi --version\n").unacquired).toEqual([]);
    expect(run("fsharpi --help\n").unacquired).toEqual([]);
  });
});
