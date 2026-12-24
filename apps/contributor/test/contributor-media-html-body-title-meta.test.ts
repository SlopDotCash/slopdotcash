// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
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

describe("HTML detection for a page starting with a body, title or meta tag", () => {
  it("refuses an HTML error page that starts with a body tag", () => {
    const verdict = verdictFor("<body><h1>404 Not Found</h1><p>The requested artifact does not exist on this server.</p></body>");
    expect(verdict).toMatchObject({ valid: false, status: "artifact-html" });
  });

  it("refuses an HTML page that starts with a title or a meta refresh", () => {
    expect(verdictFor("<title>Error</title><p>The requested artifact does not exist on this server.</p>")).toMatchObject({
      valid: false,
      status: "artifact-html",
    });
    expect(
      verdictFor('<meta http-equiv="refresh" content="0; url=/login"><p>Sign in to continue to the artifact download page.</p>'),
    ).toMatchObject({ valid: false, status: "artifact-html" });
  });

  it("does not call log text that merely starts with a longer tag-like word HTML", () => {
    const verdict = verdictFor("<metadata> run 42 region eu-west request 12345 status ok duration 12ms\n".repeat(2));
    expect(verdict).not.toMatchObject({ status: "artifact-html" });
  });
});
