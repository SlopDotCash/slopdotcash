// spec/contributor/runEvidence.md, "The same local run resumes its own server record and bounded exact upload"
import { describe, expect, it } from "vitest";
import { traceContentType } from "../src/runs/validation.ts";

describe("trace content type charset", () => {
  it("refuses a trace declared in a charset other than the UTF-8 the upload is read as", () => {
    expect(traceContentType("text/plain")).toBe("text/plain");
    expect(traceContentType("application/x-ndjson; charset=utf-8")).toBe("application/x-ndjson");
    expect(traceContentType('text/plain; charset="UTF-8"')).toBe("text/plain");
    expect(traceContentType("text/plain; charset = utf-8")).toBe("text/plain");
    expect(traceContentType("text/plain; boundary=abc")).toBe("text/plain");

    expect(traceContentType("text/plain; charset=iso-8859-1")).toBeUndefined();
    expect(traceContentType("application/x-ndjson; charset=windows-1252")).toBeUndefined();
    expect(traceContentType("text/plain; charset=")).toBeUndefined();
    expect(traceContentType("text/plain; charset")).toBeUndefined();
    expect(traceContentType("text/plain; charset=utf-8; charset=iso-8859-1")).toBeUndefined();
    expect(traceContentType("application/json; charset=utf-8")).toBeUndefined();
  });
});
