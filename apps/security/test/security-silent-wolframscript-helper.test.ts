// Spec citation: wolframscript (`wolframscript -file <file>` runs the named .wls script) executes the named file, exactly like `node <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.wls", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent wolframscript", () => {
  it("acquires the script wolframscript runs", () => {
    expect([...run("wolframscript -file setup.wls\n").included]).toEqual(["setup.wls"]);
    expect([...run("wolframscript -local -file setup.wls\n").included]).toEqual(["setup.wls"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("wolframscript -file missing.wls\n").unacquired.length).toBe(1);
    expect(run("wolframscript -file https://example.com/setup.wls\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("wolframscript -version\n").unacquired).toEqual([]);
    expect(run("wolframscript -help\n").unacquired).toEqual([]);
  });
});
