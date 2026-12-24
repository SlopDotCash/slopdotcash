// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { judgeBody } from "../src/artifacts/media.ts";

const encoder = new TextEncoder();

function verdict(extension: string, contentType: string, text: string) {
  const bytes = encoder.encode(text);
  return judgeBody(
    { status: 200, contentType, contentLength: String(bytes.length), contentRange: undefined, bytes, ended: true },
    { rowId: "domain-artifacts", expectedKind: "document", extension, fullContentLimit: undefined },
  );
}

describe("document JSON shape follows the file extension over a conflicting content type", () => {
  it("accepts pretty-printed .json evidence served as ndjson", () => {
    const text = JSON.stringify(
      { service: "api", status: "ok", entries: [{ level: "info", message: "started and healthy" }] },
      null,
      2,
    );
    expect(verdict(".json", "application/x-ndjson", text).valid).toBe(true);
  });

  it("accepts .jsonl evidence served as application/json", () => {
    const text = [
      JSON.stringify({ service: "api", status: "started", level: "info" }),
      JSON.stringify({ service: "api", status: "finished", level: "info" }),
    ].join("\n");
    expect(verdict(".jsonl", "application/json", text).valid).toBe(true);
  });

  it("still refuses malformed .json evidence whatever the content type says", () => {
    const text = "service api status unknown because this record never became json at all";
    expect(verdict(".json", "application/x-ndjson", text).valid).toBe(false);
  });
});
