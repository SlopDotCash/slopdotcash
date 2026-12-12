// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { inspectRepository } from "../src/scanner/inspect/inspection.ts";

const utf8 = (text: string) => new TextEncoder().encode(text);
const downloadsOf = (script: string) =>
  inspectRepository({ files: [{ path: "install.sh", bytes: utf8(script) }] }).downloads;

describe('install-time download line continuations (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("records downloads whose command continues onto the next line", () => {
    expect(downloadsOf("curl \\\n  https://example.invalid/a.sh\n")).toEqual([
      "https://example.invalid/a.sh",
    ]);
    expect(
      downloadsOf("curl -fsSL \\\n  -o a.sh \\\n  https://example.invalid/a.sh\n"),
    ).toEqual(["https://example.invalid/a.sh"]);
    expect(
      downloadsOf("certutil \\\n  -urlcache -f https://example.invalid/a.exe a.exe\n"),
    ).toEqual(["https://example.invalid/a.exe"]);
    expect(
      downloadsOf("bitsadmin /transfer job \\\n  https://example.invalid/a.exe C:\\a.exe\n"),
    ).toEqual(["https://example.invalid/a.exe"]);
    expect(
      downloadsOf("Invoke-WebRequest `\n  -Uri https://example.invalid/a.zip -OutFile a.zip\n"),
    ).toEqual(["https://example.invalid/a.zip"]);
  });

  it("does not join a download command to a URL on a later plain line", () => {
    expect(downloadsOf("curl --help\necho https://example.invalid/not-a-download\n")).toEqual([]);
  });

  it("still excludes an upload whose transfer type is on a continued line", () => {
    expect(
      downloadsOf(
        "Start-BitsTransfer `\n  -TransferType Upload -Source a.zip -Destination https://example.invalid/up\n",
      ),
    ).toEqual([]);
    expect(
      downloadsOf("bitsadmin /transfer job /upload \\\n  a.zip https://example.invalid/up\n"),
    ).toEqual([]);
  });
});
