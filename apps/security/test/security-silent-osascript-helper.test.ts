// Spec citation: osascript (`osascript <file>` runs the named AppleScript file) executes the named file, exactly like `node <script>` does, executes the named file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.applescript", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent osascript", () => {
  it("acquires the script osascript runs", () => {
    expect([...run("osascript setup.applescript\n").included]).toEqual(["setup.applescript"]);
    expect([...run("osascript -l AppleScript setup.applescript\n").included]).toEqual(["setup.applescript"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("osascript missing.applescript\n").unacquired.length).toBe(1);
    expect(run("osascript https://example.com/setup.applescript\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("osascript -h\n").unacquired).toEqual([]);
    expect(run("osascript --help\n").unacquired).toEqual([]);
  });
});
