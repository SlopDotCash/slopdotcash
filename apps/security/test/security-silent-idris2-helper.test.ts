// Spec citation: Idris 2 (`idris2`) loads the positional file argument and, with `--exec <fn>`, executes it, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.idr", text: "main : IO ()\nmain = pure ()\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent idris2", () => {
  it("acquires the script idris2 loads", () => {
    expect([...run("idris2 setup.idr\n").included]).toEqual(["setup.idr"]);
    expect([...run("idris2 --check setup.idr\n").included]).toEqual(["setup.idr"]);
    expect([...run("idris2 --exec main setup.idr\n").included]).toEqual(["setup.idr"]);
    expect([...run("idris2 -p contrib setup.idr\n").included]).toEqual(["setup.idr"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("idris2 missing.idr\n").unacquired.length).toBe(1);
    expect(run("idris2 https://example.com/setup.idr\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("idris2 --version\n").unacquired).toEqual([]);
    expect(run("idris2 --help\n").unacquired).toEqual([]);
  });
});
