// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { assert, describe, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";

describe('localInstallHelpers wrapped cd (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  const files = [
    { path: "package.json", text: "{}" },
    { path: "helper.sh", text: "#!/bin/sh\necho root\n" },
    { path: "sub/helper.sh", text: "#!/bin/sh\necho sub\n" },
  ];
  const run = (command: string) => {
    const result = localInstallHelpers(files, [{ path: "package.json#scripts.postinstall", text: command, directory: "" }]);
    return { included: [...result.included], gap: result.unacquired.length > 0 };
  };

  it("a cd run through a child-process wrapper does not move the shell, so the launch resolves where the shell stayed", () => {
    assert.deepStrictEqual(run("timeout 5 cd sub; sh ./helper.sh"), { included: ["helper.sh"], gap: false });
    assert.deepStrictEqual(run("env cd sub; sh ./helper.sh"), { included: ["helper.sh"], gap: false });
    assert.deepStrictEqual(run("nohup cd sub; sh ./helper.sh"), { included: ["helper.sh"], gap: false });
    assert.deepStrictEqual(run("/usr/bin/time cd sub; sh ./helper.sh"), { included: ["helper.sh"], gap: false });
    assert.deepStrictEqual(run("'time' cd sub; sh ./helper.sh"), { included: ["helper.sh"], gap: false });
    assert.deepStrictEqual(run("/bin/cd sub; sh ./helper.sh"), { included: ["helper.sh"], gap: false });
    assert.deepStrictEqual(run("'cd' sub; sh ./helper.sh"), { included: ["helper.sh"], gap: false });
  });

  it("a cd the shell itself runs still enters its directory", () => {
    assert.deepStrictEqual(run("cd sub; sh ./helper.sh"), { included: ["sub/helper.sh"], gap: false });
    assert.deepStrictEqual(run("time cd sub; sh ./helper.sh"), { included: ["sub/helper.sh"], gap: false });
    assert.deepStrictEqual(run("builtin cd sub; sh ./helper.sh"), { included: ["sub/helper.sh"], gap: false });
    assert.deepStrictEqual(run("command cd sub; sh ./helper.sh"), { included: ["sub/helper.sh"], gap: false });
  });
});
