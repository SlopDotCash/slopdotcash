// Spec citation: Julia (`julia <file>` runs the named .jl script) executes the named file, exactly like `node <script>` does, executes the named file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.jl", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent julia", () => {
  it("acquires the script julia runs", () => {
    expect([...run("julia setup.jl\n").included]).toEqual(["setup.jl"]);
    expect([...run("julia --project=. setup.jl\n").included]).toEqual(["setup.jl"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("julia missing.jl\n").unacquired.length).toBe(1);
    expect(run("julia https://example.com/setup.jl\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("julia --version\n").unacquired).toEqual([]);
    expect(run("julia --help\n").unacquired).toEqual([]);
  });
});
