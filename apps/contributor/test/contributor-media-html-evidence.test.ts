import { describe, expect, it } from "vitest";
import { judgeBody } from "../src/artifacts/media.ts";

const report = new TextEncoder().encode(
  "<!doctype html>\n<html><head><title>coverage</title></head><body>" +
    "<h1>Coverage report</h1><p>All suites passed with substantive detail.</p>".repeat(4) +
    "</body></html>\n",
);

describe("html evidence documents", () => {
  it("accepts a substantive .html evidence document", () => {
    const verdict = judgeBody(
      { status: 200, contentType: "text/html", contentLength: String(report.length), contentRange: null, bytes: report, ended: true },
      { rowId: "domain-artifacts", expectedKind: "document", extension: ".html", fullContentLimit: undefined },
    );
    expect(verdict.valid).toBe(true);
  });

  it("still refuses an HTML page served for a .txt artifact", () => {
    const verdict = judgeBody(
      { status: 200, contentType: "text/html", contentLength: String(report.length), contentRange: null, bytes: report, ended: true },
      { rowId: "backend-logs", expectedKind: "document", extension: ".txt", fullContentLimit: undefined },
    );
    expect(verdict.valid).toBe(false);
    if (!verdict.valid) expect(verdict.status).toBe("artifact-html");
  });

  it("still refuses a trivial .html document", () => {
    const trivial = new TextEncoder().encode("<html></html>");
    const verdict = judgeBody(
      { status: 200, contentType: "text/html", contentLength: String(trivial.length), contentRange: null, bytes: trivial, ended: true },
      { rowId: "domain-artifacts", expectedKind: "document", extension: ".html", fullContentLimit: undefined },
    );
    expect(verdict.valid).toBe(false);
  });
});
