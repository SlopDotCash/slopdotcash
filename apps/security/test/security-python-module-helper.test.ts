// Spec citation: CPython command-line reference, "-m module-name: search sys.path for the named module and run its contents as the __main__ module". A module run therefore executes a local file (evil.py) that the install-helper scan must acquire or flag, unlike -c inline code which is already in the reviewed source text.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [{ path: "evil.py", text: "print(1)\n" }];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers python -m module", () => {
  it("flags a module run whose file was not acquired", () => {
    expect(run("python3 -m evil\n").unacquired.length).toBe(1);
  });
  it("still admits inline code and acquires a named script", () => {
    expect(run("python3 -c 'print(1)'\n").unacquired).toEqual([]);
    expect([...run("python3 evil.py\n").included]).toEqual(["evil.py"]);
  });
});
