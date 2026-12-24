// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { assert, describe, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";

const files = [
  { path: "package.json", text: "{}" },
  { path: "helper", text: "#!/bin/sh\necho real\n" },
  { path: "other", text: "#!/bin/sh\necho other\n" },
];
const run = (command: string) => {
  const result = localInstallHelpers(files, [
    { path: "package.json#scripts.postinstall", text: command, directory: "" },
  ]);
  return { included: [...result.included].sort(), unacquired: result.unacquired };
};

describe('localInstallHelpers heredoc parsing (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("includes a helper launched from a shell heredoc body", () => {
    assert.deepStrictEqual(run("sh <<'EOF'\n./helper\nEOF"), { included: ["helper"], unacquired: [] });
    assert.deepStrictEqual(run("bash -s <<'EOF'\n./helper\nEOF"), { included: ["helper"], unacquired: [] });
    assert.deepStrictEqual(run("sh -e <<EOF\n./helper\nEOF"), { included: ["helper"], unacquired: [] });
  });

  it("keeps a data heredoc and a script's stdin heredoc out of the helper set", () => {
    assert.deepStrictEqual(run("cat > notes.txt <<'EOF'\n./helper\nEOF"), { included: [], unacquired: [] });
    assert.deepStrictEqual(run("sh ./helper <<'EOF'\n./other\nEOF"), { included: ["helper"], unacquired: [] });
  });

  it("records a visibility gap for a non-shell interpreter heredoc", () => {
    const result = run("python3 <<'EOF'\nprint(1)\nEOF");
    assert.deepStrictEqual(result.included, []);
    assert.strictEqual(result.unacquired.length, 1);
  });
});
