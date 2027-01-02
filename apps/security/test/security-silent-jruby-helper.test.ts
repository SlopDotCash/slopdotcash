// Spec citation: JRuby (`jruby <file>` runs the named .rb script) executes the named file, exactly like `ruby <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.rb", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent jruby", () => {
  it("acquires the script jruby runs", () => {
    expect([...run("jruby setup.rb\n").included]).toEqual(["setup.rb"]);
    expect([...run("jruby -w setup.rb\n").included]).toEqual(["setup.rb"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("jruby missing.rb\n").unacquired.length).toBe(1);
    expect(run("jruby https://example.com/setup.rb\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("jruby --version\n").unacquired).toEqual([]);
    expect(run("jruby --help\n").unacquired).toEqual([]);
  });
});
