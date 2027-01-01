// Spec citation: SML/NJ (`sml`) loads each positional file argument, and the file named by `-m <file.cm>`, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.sml", text: "val _ = 1;\n" },
  { path: "sources.cm", text: "Group is\n  setup.sml\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent sml", () => {
  it("acquires the script sml loads", () => {
    expect([...run("sml setup.sml\n").included]).toEqual(["setup.sml"]);
    expect([...run("sml -- setup.sml\n").included]).toEqual(["setup.sml"]);
    expect([...run("sml -m sources.cm\n").included]).toEqual(["sources.cm"]);
    expect([...run("sml -Cprint.depth=10 setup.sml\n").included]).toEqual(["setup.sml"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("sml missing.sml\n").unacquired.length).toBe(1);
    expect(run("sml -m missing.cm\n").unacquired.length).toBe(1);
    expect(run("sml https://example.com/setup.sml\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("sml --version\n").unacquired).toEqual([]);
    expect(run("sml --help\n").unacquired).toEqual([]);
  });
});
