// Spec citation: PowerShell (`pwsh <file>` / `pwsh -File <file>` runs the named .ps1 script) executes the named file, exactly like `node <script>` does, executes the named file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.ps1", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent pwsh", () => {
  it("acquires the script pwsh runs", () => {
    expect([...run("pwsh setup.ps1\n").included]).toEqual(["setup.ps1"]);
    expect([...run("pwsh -NoProfile -File setup.ps1\n").included]).toEqual(["setup.ps1"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("pwsh missing.ps1\n").unacquired.length).toBe(1);
    expect(run("pwsh https://example.com/setup.ps1\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("pwsh -Version\n").unacquired).toEqual([]);
    expect(run("pwsh -Help\n").unacquired).toEqual([]);
  });
});
