// Spec citation: Tcl (`tclsh <file>` runs the named .tcl script) executes the named file, exactly like `node <script>` does, executes the named file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.tcl", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent tclsh", () => {
  it("acquires the script tclsh runs", () => {
    expect([...run("tclsh setup.tcl\n").included]).toEqual(["setup.tcl"]);
    expect([...run("tclsh setup.tcl arg\n").included]).toEqual(["setup.tcl"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("tclsh missing.tcl\n").unacquired.length).toBe(1);
    expect(run("tclsh https://example.com/setup.tcl\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("tclsh --version\n").unacquired).toEqual([]);
    expect(run("tclsh --help\n").unacquired).toEqual([]);
  });
});
