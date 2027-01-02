// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { judgeBody } from "../src/artifacts/media.ts";

function htmlVerdict(body: string) {
  return judgeBody(
    {
      status: 200,
      contentType: "text/plain",
      contentLength: String(new TextEncoder().encode(body).length),
      contentRange: undefined,
      bytes: new TextEncoder().encode(body),
      ended: true,
    },
    {
      rowId: "backend-logs",
      expectedKind: "document",
      extension: ".log",
      fullContentLimit: undefined,
    },
  );
}

describe("HTML sniffing refuses body, title and meta pages as artifacts", () => {
  it("refuses an HTML error page starting with <body> as artifact-html", () => {
    const verdict = htmlVerdict("<body><h1>404 Not Found</h1><p>The artifact is missing.</p></body>");

    expect(verdict.valid).toBe(false);
    if (!verdict.valid) expect(verdict.status).toBe("artifact-html");
  });

  it("refuses an HTML error page starting with <title> as artifact-html", () => {
    const verdict = htmlVerdict("<title>Error</title><p>Something went wrong.</p>");

    expect(verdict.valid).toBe(false);
    if (!verdict.valid) expect(verdict.status).toBe("artifact-html");
  });

  it("refuses a meta-refresh redirect page starting with <meta> as artifact-html", () => {
    const verdict = htmlVerdict('<meta http-equiv="refresh" content="0; url=/login">');

    expect(verdict.valid).toBe(false);
    if (!verdict.valid) expect(verdict.status).toBe("artifact-html");
  });

  it("refuses an uppercase <BODY> page as artifact-html", () => {
    const verdict = htmlVerdict("<BODY><h1>404 Not Found</h1></BODY>");

    expect(verdict.valid).toBe(false);
    if (!verdict.valid) expect(verdict.status).toBe("artifact-html");
  });

  it("still refuses a page starting with <html> as artifact-html", () => {
    const verdict = htmlVerdict("<html><body><h1>404 Not Found</h1></body></html>");

    expect(verdict.valid).toBe(false);
    if (!verdict.valid) expect(verdict.status).toBe("artifact-html");
  });

  it("does not treat a log starting with <metadata> as HTML", () => {
    const verdict = htmlVerdict(
      '<metadata version="1">\n2026-12-24T20:00:00Z INFO GET /health HTTP/1.1 200 ok\n2026-12-24T20:00:01Z INFO GET /ready HTTP/1.1 200 ok\n2026-12-24T20:00:02Z WARN retrying fetch\n',
    );

    expect(verdict.valid).toBe(true);
  });
});
