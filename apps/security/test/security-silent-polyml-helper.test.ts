// Spec citation: Poly/ML (`poly --use FILE`, `poly --script FILE`) reads and executes the named ML file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.sml", text: "val _ = print \"hi\\n\";\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent polyml", () => {
  it("acquires the script poly loads", () => {
    expect([...run("poly --use setup.sml\n").included]).toEqual(["setup.sml"]);
    expect([...run("poly --script setup.sml\n").included]).toEqual(["setup.sml"]);
    expect([...run("poly -q --use setup.sml\n").included]).toEqual(["setup.sml"]);
    expect([...run("poly --use=setup.sml\n").included]).toEqual(["setup.sml"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("poly --use missing.sml\n").unacquired.length).toBe(1);
    expect(run("poly --script https://example.com/setup.sml\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("poly -v\n").unacquired).toEqual([]);
    expect(run("poly --help\n").unacquired).toEqual([]);
  });
});
