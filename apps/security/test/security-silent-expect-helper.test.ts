// Spec citation: expect (`expect <file>` or `expect -f <file>` runs the named Expect/Tcl script) executes the named file, exactly like `tclsh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.exp", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent expect", () => {
  it("acquires the script expect runs", () => {
    expect([...run("expect setup.exp\n").included]).toEqual(["setup.exp"]);
    expect([...run("expect -f setup.exp\n").included]).toEqual(["setup.exp"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("expect missing.exp\n").unacquired.length).toBe(1);
    expect(run("expect https://example.com/setup.exp\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("expect -v\n").unacquired).toEqual([]);
  });
});
