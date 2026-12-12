// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { judgeBody } from "../src/artifacts/media.ts";

const report = new TextEncoder().encode(
  [
    "<!doctype html>",
    "<html><head><title>Coverage report</title></head><body>",
    "<h1>Coverage summary for the changed modules</h1>",
    "<p>Statements 1842 of 1900 covered, branches 640 of 700 covered, functions 210 of 220 covered.</p>",
    "<p>Uncovered lines are listed per file in the detailed tables below this summary section.</p>",
    "</body></html>",
    "",
  ].join("\n"),
);

function received(bytes: Uint8Array, contentType: string) {
  return {
    status: 200,
    contentType,
    contentLength: String(bytes.length),
    contentRange: undefined,
    bytes,
    ended: true,
  };
}

describe("HTML document evidence", () => {
  it("accepts a substantive HTML report linked as a .html document artifact", () => {
    const verdict = judgeBody(received(report, "text/html; charset=utf-8"), {
      rowId: "domain-artifacts",
      expectedKind: "document",
      extension: ".html",
      fullContentLimit: undefined,
    });

    expect(verdict).toEqual({ valid: true, complete: true, document: true });
  });

  it("still refuses HTML when a screenshot was expected", () => {
    const verdict = judgeBody(received(report, "text/html"), {
      rowId: "before-screenshots",
      expectedKind: "image",
      extension: ".png",
      fullContentLimit: undefined,
    });

    expect(verdict.valid).toBe(false);
    if (!verdict.valid) expect(verdict.status).toBe("artifact-html");
  });

  it("still refuses HTML served for a .log document artifact", () => {
    const verdict = judgeBody(received(report, "text/html"), {
      rowId: "backend-logs",
      expectedKind: "document",
      extension: ".log",
      fullContentLimit: undefined,
    });

    expect(verdict.valid).toBe(false);
    if (!verdict.valid) expect(verdict.status).toBe("artifact-html");
  });

  it("refuses a trivial HTML page even as a .html document artifact", () => {
    const trivial = new TextEncoder().encode("<html><body>hi</body></html>\n");
    const verdict = judgeBody(received(trivial, "text/html"), {
      rowId: "domain-artifacts",
      expectedKind: "document",
      extension: ".html",
      fullContentLimit: undefined,
    });

    expect(verdict.valid).toBe(false);
    if (!verdict.valid) expect(verdict.status).toBe("artifact-invalid");
  });
});
