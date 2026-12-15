// spec/contributor/runEvidence.md, "The same local run resumes its own server record and bounded exact upload"
import { describe, expect, it } from "vitest";
import { traceContentType } from "../src/runs/validation.ts";

describe("traceContentType charset parameter", () => {
  it("refuses a trace declared in a charset other than utf-8", () => {
    expect(traceContentType("text/plain; charset=latin1")).toBeUndefined();
    expect(traceContentType('application/x-ndjson; charset="utf-16"')).toBeUndefined();
    expect(traceContentType("text/plain; charset=")).toBeUndefined();
    expect(traceContentType("text/plain; charset=utf-8; charset=latin1")).toBeUndefined();
  });

  it("keeps plain, utf-8, and other-parameter declarations as before", () => {
    expect(traceContentType("text/plain")).toBe("text/plain");
    expect(traceContentType("text/plain; charset=utf-8")).toBe("text/plain");
    expect(traceContentType('application/x-ndjson; Charset="UTF-8"')).toBe("application/x-ndjson");
    expect(traceContentType("text/plain; boundary=abc")).toBe("text/plain");
    expect(traceContentType("application/json; charset=utf-8")).toBeUndefined();
  });
});
