// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { judgeBody } from "../src/artifacts/media.ts";

const deep = "[".repeat(20_000) + "]".repeat(20_000);

const judge = (text: string, rowId = "llm-trajectory") => {
  const bytes = new TextEncoder().encode(text);
  return judgeBody(
    { status: 200, contentType: "application/json", contentLength: String(bytes.length), contentRange: undefined, bytes, ended: true },
    { rowId, expectedKind: "document", extension: ".json", fullContentLimit: undefined },
  );
};

describe("structured document judging", () => {
  it('refuses a deeply nested JSON trajectory as invalid instead of overflowing the stack (spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority")', () => {
    const verdict = judge(`{"provider":"abcd","model":"efgh","input":"12345678","output":"87654321","nested":${deep}}`);
    expect(verdict).toEqual({
      valid: false,
      complete: true,
      document: true,
      status: "artifact-invalid",
      detail: "trajectory evidence lacks substantive model/input/output records",
    });
  });

  it('refuses deeply nested JSON log evidence as invalid (spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority")', () => {
    const verdict = judge(`{"level":"error","message":"request failed with status 500","service":"api","nested":${deep}}`, "backend-logs");
    expect(verdict).toEqual({
      valid: false,
      complete: true,
      document: true,
      status: "artifact-invalid",
      detail: "log evidence needs at least three recognizable log lines or structured records",
    });
  });

  it('accepts deeply nested JSON in a document row that is neither logs nor a trajectory (spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority")', () => {
    const verdict = judge(`{"source":"ocr-triage","readout":"text readout of the settings page header","nested":${deep}}`, "domain-artifacts");
    expect(verdict).toEqual({ valid: true, complete: true, document: true });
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
