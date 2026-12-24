import { describe, expect, it } from "vitest";
import { judgeBody } from "../src/artifacts/media.ts";

const verdictFor = (text: string) => {
  const bytes = new TextEncoder().encode(text);
  return judgeBody(
    {
      status: 200,
      contentType: "text/plain",
      contentLength: String(bytes.length),
      contentRange: undefined,
      bytes,
      ended: true,
    },
    { rowId: "backend-logs", expectedKind: "document", extension: ".log", fullContentLimit: undefined },
  );
};

describe("HTML detection behind a leading comment or prolog", () => {
  it("refuses an HTML page that starts with a comment", () => {
    const verdict = verdictFor("<!-- release notes -->\n<html><body>not found</body></html>");
    expect(verdict).toMatchObject({ valid: false, status: "artifact-html" });
  });

  it("refuses an XHTML page that starts with an XML prolog", () => {
    const verdict = verdictFor('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html><body>error</body></html>');
    expect(verdict).toMatchObject({ valid: false, status: "artifact-html" });
  });

  it("does not call a comment followed by plain text HTML", () => {
    const verdict = verdictFor("<!-- run 42 -->\n2026-12-01T00:00:00Z INFO GET /health HTTP/1.1 200 ok\n".repeat(2));
    expect(verdict).not.toMatchObject({ status: "artifact-html" });
  });
});
