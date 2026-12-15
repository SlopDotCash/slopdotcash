// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { assert, describe, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";

describe('localInstallHelpers tar execution (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  const files = [
    { path: "package.json", text: "{}" },
    { path: "helper.sh", text: "#!/bin/sh\necho root\n" },
  ];
  const run = (command: string) => {
    const result = localInstallHelpers(files, [{ path: "package.json#scripts.postinstall", text: command, directory: "" }]);
    return { included: [...result.included], gap: result.unacquired.length > 0 };
  };

  it("a tar option that runs a command keeps install coverage partial", () => {
    assert.deepStrictEqual(run("tar --checkpoint-action=exec=./helper.sh -cf out.tar files"), { included: [], gap: true });
    assert.deepStrictEqual(run("tar --checkpoint-action exec=./helper.sh -cf out.tar files"), { included: [], gap: true });
    assert.deepStrictEqual(run("tar -I ./helper.sh -cf out.tar files"), { included: [], gap: true });
    assert.deepStrictEqual(run("tar -I./helper.sh -cf out.tar files"), { included: [], gap: true });
    assert.deepStrictEqual(run("tar --use-compress-program=./helper.sh -cf out.tar files"), { included: [], gap: true });
    assert.deepStrictEqual(run("tar --to-command=./helper.sh -xf out.tar"), { included: [], gap: true });
    assert.deepStrictEqual(run("tar -F ./helper.sh -cf out.tar files"), { included: [], gap: true });
    assert.deepStrictEqual(run("tar --info-script=./helper.sh -cf out.tar files"), { included: [], gap: true });
    assert.deepStrictEqual(run("tar --new-volume-script ./helper.sh -cf out.tar files"), { included: [], gap: true });
  });

  it("plain tar archiving stays covered", () => {
    assert.deepStrictEqual(run("tar -cf out.tar files"), { included: [], gap: false });
    assert.deepStrictEqual(run("tar -xzf out.tar"), { included: [], gap: false });
    assert.deepStrictEqual(run("tar cf out.tar files"), { included: [], gap: false });
    assert.deepStrictEqual(run("tar -cfFile.tar files"), { included: [], gap: false });
    assert.deepStrictEqual(run("tar -I gzip -cf out.tar files"), { included: [], gap: false });
    assert.deepStrictEqual(run("tar --use-compress-program=gzip -cf out.tar files"), { included: [], gap: false });
    assert.deepStrictEqual(run("tar --checkpoint-action=echo=done -cf out.tar files"), { included: [], gap: false });
  });
});
