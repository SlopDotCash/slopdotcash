// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { framing, judgeBody } from "../src/artifacts/media.ts";

describe("ranged response framing completeness and header consistency", () => {
  it("does not mark an unended full-file Content-Range read complete when fewer bytes than total were read", () => {
    const partialBytes = new Uint8Array(1024);
    const result = framing({
      status: 206,
      contentLength: "100000",
      contentRange: "bytes 0-99999/100000",
      bytes: partialBytes,
      ended: false,
    });

    expect(result).toEqual({
      complete: false,
      totalBytes: 100000,
      lengthError: null,
    });
  });

  it("refuses an unended full-file Content-Range document under fullContentLimit", () => {
    const partialDoc = new TextEncoder().encode("2026-12-01T00:00:00Z INFO GET /health HTTP/1.1 200 ok\n".repeat(4));
    const verdict = judgeBody(
      {
        status: 206,
        contentType: "text/plain",
        contentLength: String(partialDoc.length + 5000),
        contentRange: `bytes 0-${partialDoc.length + 4999}/${partialDoc.length + 5000}`,
        bytes: partialDoc,
        ended: false,
      },
      {
        rowId: "backend-logs",
        expectedKind: "document",
        extension: ".log",
        fullContentLimit: 1024,
      },
    );

    expect(verdict.valid).toBe(false);
    expect(verdict.complete).toBe(false);
  });

  it("rejects conflicting Content-Length and Content-Range headers", () => {
    const bytes = new Uint8Array(100);
    const result = framing({
      status: 206,
      contentLength: "50",
      contentRange: "bytes 0-99/200",
      bytes,
      ended: true,
    });

    expect(result.lengthError).not.toBeNull();
    expect(result.complete).toBe(false);
  });

  it("marks a full-file Content-Range complete once all declared bytes are received", () => {
    const bytes = new Uint8Array(128);
    const result = framing({
      status: 206,
      contentLength: "128",
      contentRange: "bytes 0-127/128",
      bytes,
      ended: true,
    });

    expect(result).toEqual({
      complete: true,
      totalBytes: 128,
      lengthError: null,
    });
  });

  it("reads a Content-Range whose complete length the server does not know as an incomplete prefix", () => {
    const bytes = new Uint8Array(500);
    const result = framing({
      status: 206,
      contentLength: "500",
      contentRange: "bytes 0-499/*",
      bytes,
      ended: true,
    });

    expect(result).toEqual({
      complete: false,
      totalBytes: null,
      lengthError: null,
    });
  });

  it("still refuses the unsatisfied-range form and a conflicting length beside an unknown total", () => {
    const bytes = new Uint8Array(500);
    for (const [contentLength, contentRange] of [["500", "bytes */500"], ["50", "bytes 0-499/*"]] as const) {
      const result = framing({ status: 206, contentLength, contentRange, bytes, ended: true });
      expect(result.complete).toBe(false);
      expect(result.lengthError).not.toBeNull();
    }
  });
});
