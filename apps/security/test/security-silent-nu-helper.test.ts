// Spec citation: Nushell (`nu <file>` runs the named Nushell script, and `--config <file>`/`--env-config <file>` load and execute the named config file at startup) executes the named file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.nu", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent nu", () => {
  it("acquires the script nu loads", () => {
    expect([...run("nu setup.nu\n").included]).toEqual(["setup.nu"]);
    expect([...run("nu --config setup.nu setup.nu\n").included]).toEqual(["setup.nu"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("nu missing.nu\n").unacquired.length).toBe(1);
    expect(run("nu https://example.com/setup.nu\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("nu --version\n").unacquired).toEqual([]);
    expect(run("nu --help\n").unacquired).toEqual([]);
  });
});
