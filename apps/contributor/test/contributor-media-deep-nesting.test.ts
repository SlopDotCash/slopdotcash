// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { judgeBody } from "../src/artifacts/media.ts";

function judgeJson(text: string, rowId: string) {
  const bytes = new TextEncoder().encode(text);
  return judgeBody(
    { status: 200, contentType: "application/json", contentLength: String(bytes.length), contentRange: undefined, bytes, ended: true },
    { rowId, expectedKind: "document", extension: ".json", fullContentLimit: undefined },
  );
}

const deep = (inner: string) => `${"[".repeat(100_000)}${inner}${"]".repeat(100_000)}`;
const words = '"alpha beta gamma delta epsilon zeta eta theta iota kappa lambda"';

describe("deeply nested JSON evidence documents", () => {
  it("refuses a deeply nested llm-trajectory document instead of throwing", () => {
    const verdict = judgeJson(deep(words), "llm-trajectory");
    expect(verdict.valid).toBe(false);
    if (!verdict.valid) expect(verdict.status).toBe("artifact-invalid");
  });

  it("refuses a deeply nested backend-logs document instead of throwing", () => {
    const verdict = judgeJson(`[${deep(words)},{}]`, "backend-logs");
    expect(verdict.valid).toBe(false);
    if (!verdict.valid) expect(verdict.status).toBe("artifact-invalid");
  });

  it("still accepts a substantive llm-trajectory document", () => {
    const verdict = judgeJson(
      JSON.stringify({
        provider: "anthropic",
        model: "claude-sonnet",
        input: "please fix the failing parser test case",
        output: "the parser now accepts the documented input form",
      }),
      "llm-trajectory",
    );
    expect(verdict.valid).toBe(true);
  });
});
