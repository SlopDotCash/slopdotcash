// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { judgeBody } from "../src/artifacts/media.ts";

const judge = (text: string) => {
  const bytes = new TextEncoder().encode(text);
  return judgeBody(
    { status: 200, contentType: "text/markdown", contentLength: String(bytes.length), bytes, ended: true },
    { rowId: "document", expectedKind: "document", extension: ".md" },
  );
};

describe("judgeBody HTML opening", () => {
  it("does not call a document opening with a header element an HTML page", () => {
    const text = "<header>Evidence summary</header>\n\nThe release run completed every recorded check with the expected output and timing.\n";
    expect(judge(text).valid).toBe(true);
  });

  it("still refuses a document that is an HTML page", () => {
    const text = "<html><head><title>Evidence</title></head><body>The release run completed every recorded check.</body></html>\n";
    expect(judge(text).valid).toBe(false);
  });
});
