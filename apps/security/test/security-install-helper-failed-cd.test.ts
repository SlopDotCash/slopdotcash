// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { assert, describe, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";

describe('localInstallHelpers failed cd (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  const files = [
    { path: "package.json", text: "{}" },
    { path: "helper.sh", text: "#!/bin/sh\necho root\n" },
    { path: "sub/helper.sh", text: "#!/bin/sh\necho sub\n" },
  ];
  const run = (command: string) => {
    const result = localInstallHelpers(files, [{ path: "package.json#scripts.postinstall", text: command, directory: "" }]);
    return { included: [...result.included], gap: result.unacquired.length > 0 };
  };

  it("a launch after a failed cd runs from the original directory, so it stays uncovered", () => {
    assert.deepStrictEqual(run("cd sub || sh ./helper.sh"), { included: [], gap: true });
    assert.deepStrictEqual(run("cd sub || true; sh ./helper.sh"), { included: [], gap: true });
  });

  it("a cd that must have succeeded still enters its directory", () => {
    assert.deepStrictEqual(run("cd sub && sh ./helper.sh"), { included: ["sub/helper.sh"], gap: false });
    assert.deepStrictEqual(run("cd sub; sh ./helper.sh"), { included: ["sub/helper.sh"], gap: false });
  });
});
