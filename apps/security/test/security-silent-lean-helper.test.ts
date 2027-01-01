// Spec citation: Lean (`lean`) elaborates and, with `--run`, executes the positional file argument, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.lean", text: "def main : IO Unit := pure ()\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent lean", () => {
  it("acquires the script lean loads", () => {
    expect([...run("lean setup.lean\n").included]).toEqual(["setup.lean"]);
    expect([...run("lean --run setup.lean\n").included]).toEqual(["setup.lean"]);
    expect([...run("lean -o setup.olean setup.lean\n").included]).toEqual(["setup.lean"]);
    expect([...run("lean --root . setup.lean\n").included]).toEqual(["setup.lean"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("lean missing.lean\n").unacquired.length).toBe(1);
    expect(run("lean https://example.com/setup.lean\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("lean --version\n").unacquired).toEqual([]);
    expect(run("lean --help\n").unacquired).toEqual([]);
  });
});
