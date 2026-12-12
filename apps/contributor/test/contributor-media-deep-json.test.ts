// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { judgeBody } from "../src/artifacts/media.ts";

const judge = (text: string) => {
  const bytes = new TextEncoder().encode(text);
  return judgeBody(
    { status: 200, contentType: "application/json", contentLength: String(bytes.length), contentRange: undefined, bytes, ended: true },
    { rowId: "llm-trajectory", expectedKind: "document", extension: ".json", fullContentLimit: undefined },
  );
};

describe("trajectory document judging", () => {
  it('refuses a deeply nested JSON trajectory as invalid instead of overflowing the stack (spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority")', () => {
    const deep = "[".repeat(20_000) + "]".repeat(20_000);
    const verdict = judge(`{"provider":"abcd","model":"efgh","input":"12345678","output":"87654321","nested":${deep}}`);
    expect(verdict).toEqual({
      valid: false,
      complete: true,
      document: true,
      status: "artifact-invalid",
      detail: "trajectory evidence lacks substantive model/input/output records",
    });
  });

  it('accepts a substantive flat trajectory (spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority")', () => {
    const verdict = judge(JSON.stringify({
      provider: "openai",
      model: "claude-sonnet",
      input: "please summarise the merged pull request changes",
      output: "the pull request adds a bounded parser and its regression tests",
    }));
    expect(verdict).toEqual({ valid: true, complete: true, document: true });
  });
});
