// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { judgeBody } from "../src/artifacts/media.ts";

const received = (text: string) => ({
  status: 200,
  contentType: "text/plain",
  contentLength: String(new TextEncoder().encode(text).length),
  contentRange: undefined,
  bytes: new TextEncoder().encode(text),
  ended: true,
});
const expectation = { rowId: "notes", expectedKind: "document" as const, extension: ".txt", fullContentLimit: undefined };

describe("contributor artifact HTML refusal", () => {
  it("an HTML page opening with a comment or a script tag is still HTML, not a document artifact", () => {
    for (const page of [
      "<!-- saved from the browser --><html><body>evidence notes with several distinct words recorded here</body></html>",
      "<script>window.location = 'https://example.test/login'</script>evidence notes with several distinct words recorded",
      "<body>evidence notes with several distinct words recorded here for the reviewer to read</body>",
    ]) {
      const verdict = judgeBody(received(page), expectation);
      expect(verdict.valid).toBe(false);
      if (!verdict.valid) expect(verdict.status).toBe("artifact-html");
    }
    const plain = judgeBody(received("evidence notes with several distinct words recorded here for the reviewer to read today"), expectation);
    expect(plain.valid).toBe(true);
  });
});
