// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { judgeBody } from "../src/artifacts/media.ts";

const verdictFor = (text: string) =>
  judgeBody(
    { status: 200, contentType: "text/plain", contentLength: String(new TextEncoder().encode(text).length), contentRange: undefined, bytes: new TextEncoder().encode(text), ended: true },
    { rowId: "notes", expectedKind: "document", extension: ".txt", fullContentLimit: undefined },
  );

const statusOf = (text: string) => {
  const verdict = verdictFor(text);
  return verdict.valid ? undefined : verdict.status;
};

describe("judgeBody HTML response word boundary", () => {
  it("does not read a document starting with a longer word as an HTML response", () => {
    const text = "<header> release notes for the parser, covering inputs, outputs, retries, and the records each run produced in full.\n";
    expect(verdictFor(text).valid).toBe(true);
    expect(verdictFor("<headquarters> " + text.slice("<header> ".length)).valid).toBe(true);
  });

  it("still refuses an actual HTML response", () => {
    expect(statusOf("<html><head><title>Sign in</title></head><body>Please sign in to continue to the artifact download page.</body></html>")).toBe("artifact-html");
    expect(statusOf("<!doctype html><html><body>Please sign in to continue to the artifact download page right now.</body></html>")).toBe("artifact-html");
    expect(statusOf("<head><title>Sign in</title></head> Please sign in to continue to the artifact download page right now.")).toBe("artifact-html");
  });
});
