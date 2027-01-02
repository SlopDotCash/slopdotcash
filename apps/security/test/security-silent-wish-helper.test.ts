// Spec citation: wish (`wish <file>` runs the named Tcl/Tk script) executes the named file, exactly like `tclsh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.tcl", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent wish", () => {
  it("acquires the script wish runs", () => {
    expect([...run("wish setup.tcl\n").included]).toEqual(["setup.tcl"]);
    expect([...run("wish -name setup setup.tcl\n").included]).toEqual(["setup.tcl"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("wish missing.tcl\n").unacquired.length).toBe(1);
    expect(run("wish https://example.com/setup.tcl\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("wish --version\n").unacquired).toEqual([]);
  });
});
