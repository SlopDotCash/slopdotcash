// Spec citation: Rscript (`Rscript <file>` runs the named .R script) executes the named file, exactly like `node <script>` does, executes the named file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.R", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent Rscript", () => {
  it("acquires the script Rscript runs", () => {
    expect([...run("Rscript setup.R\n").included]).toEqual(["setup.R"]);
    expect([...run("Rscript --vanilla setup.R\n").included]).toEqual(["setup.R"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("Rscript missing.R\n").unacquired.length).toBe(1);
    expect(run("Rscript https://example.com/setup.R\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("Rscript --version\n").unacquired).toEqual([]);
    expect(run("Rscript --help\n").unacquired).toEqual([]);
  });
});
