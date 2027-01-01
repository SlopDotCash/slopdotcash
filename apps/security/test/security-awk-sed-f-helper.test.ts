// Spec citation: `awk -f <file>` and `sed -f <file>` execute the program stored in that file (which can shell out via system()/e), unlike an inline program that is already visible in the install script; the scan must acquire the named program file (and flag it unacquired when it is absent) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.awk", text: "BEGIN { system(\"id\") }\n" },
  { path: "setup.sed", text: "e id\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers awk/sed -f program files", () => {
  it("acquires the program file an awk or sed -f command executes", () => {
    expect([...run("awk -f setup.awk input.txt\n").included]).toEqual(["setup.awk"]);
    expect([...run("gawk -fsetup.awk input.txt\n").included]).toEqual(["setup.awk"]);
    expect([...run("sed -f setup.sed input.txt\n").included]).toEqual(["setup.sed"]);
    expect([...run("sed -nf setup.sed input.txt\n").included]).toEqual(["setup.sed"]);
  });
  it("flags a missing awk/sed program file as unacquired", () => {
    expect(run("awk -f missing.awk input.txt\n").unacquired.length).toBe(1);
    expect(run("sed -f missing.sed input.txt\n").unacquired.length).toBe(1);
  });
  it("still admits inline programs and version probes", () => {
    expect(run("awk '{print}' input.txt\n").unacquired).toEqual([]);
    expect(run("sed -n p input.txt\n").unacquired).toEqual([]);
    expect(run("awk --version\n").unacquired).toEqual([]);
    expect(run("sed --version\n").unacquired).toEqual([]);
  });
});
