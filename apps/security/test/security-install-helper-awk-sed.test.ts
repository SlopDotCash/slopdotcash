// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { assert, describe, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";

describe('localInstallHelpers awk/sed execution (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  const files = [
    { path: "package.json", text: "{}" },
    { path: "helper.sh", text: "#!/bin/sh\necho root\n" },
  ];
  const run = (command: string) => {
    const result = localInstallHelpers(files, [{ path: "package.json#scripts.postinstall", text: command, directory: "" }]);
    return { included: [...result.included], gap: result.unacquired.length > 0 };
  };

  it("an awk or sed program that runs a command keeps install coverage partial", () => {
    assert.deepStrictEqual(run("awk 'BEGIN { system(\"./helper.sh\") }'"), { included: [], gap: true });
    assert.deepStrictEqual(run("gawk 'BEGIN { print \"x\" | \"./helper.sh\" }'"), { included: [], gap: true });
    assert.deepStrictEqual(run("sed -n '1e ./helper.sh' package.json"), { included: [], gap: true });
    assert.deepStrictEqual(run("sed 's/x/y/e' package.json"), { included: [], gap: true });
    assert.deepStrictEqual(run("sed -e 'e ./helper.sh' package.json"), { included: [], gap: true });
    assert.deepStrictEqual(run("sed '1,2e ./helper.sh' package.json"), { included: [], gap: true });
    assert.deepStrictEqual(run("sed '/x/e ./helper.sh' package.json"), { included: [], gap: true });
    assert.deepStrictEqual(run("sed 's|x|y|e' package.json"), { included: [], gap: true });
    assert.deepStrictEqual(run("awk 'BEGIN { \"./helper.sh\" | getline line }'"), { included: [], gap: true });
    assert.deepStrictEqual(run("awk 'BEGIN { c = \"./helper.sh\"; c | getline line }'"), { included: [], gap: true });
    assert.deepStrictEqual(run("awk 'BEGIN { c = \"./helper.sh\"; print \"x\" | c }'"), { included: [], gap: true });
    assert.deepStrictEqual(run("sed '1!e ./helper.sh' package.json"), { included: [], gap: true });
    assert.deepStrictEqual(run("sed '/x/!e ./helper.sh' package.json"), { included: [], gap: true });
  });

  it("plain awk and sed filtering stays covered", () => {
    assert.deepStrictEqual(run("awk '{ print $1 }' package.json"), { included: [], gap: false });
    assert.deepStrictEqual(run("sed -n '1p' package.json"), { included: [], gap: false });
    assert.deepStrictEqual(run("sed 's/x/y/' package.json"), { included: [], gap: false });
    assert.deepStrictEqual(run("awk '/a|b/ { print $1 }' package.json"), { included: [], gap: false });
    assert.deepStrictEqual(run("awk '{ print \"a | b\" }' package.json"), { included: [], gap: false });
    assert.deepStrictEqual(run("sed -n '1!p' package.json"), { included: [], gap: false });
    assert.deepStrictEqual(run("sed '/x/!d' package.json"), { included: [], gap: false });
  });
});
