// Spec citation: wscript (`wscript <file>` runs the named VBScript/JScript file under Windows Script Host) executes the named file, exactly like `node <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.vbs", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent wscript", () => {
  it("acquires the script wscript runs", () => {
    expect([...run("wscript setup.vbs\n").included]).toEqual(["setup.vbs"]);
    expect([...run("wscript //nologo setup.vbs\n").included]).toEqual(["setup.vbs"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("wscript missing.vbs\n").unacquired.length).toBe(1);
    expect(run("wscript https://example.com/setup.vbs\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("wscript //?\n").unacquired).toEqual([]);
  });
});
