// spec/contributor/traceServer.md, "The run, its intents, reservation, objects and events are separate records"
import { describe, expect, it } from "vitest";
import { traceContentType } from "../src/runs/validation.ts";

describe("traceContentType parameters", () => {
  it("accepts a trace content type with well-formed parameters", () => {
    expect(traceContentType("text/plain")).toBe("text/plain");
    expect(traceContentType("text/plain; charset=utf-8")).toBe("text/plain");
    expect(traceContentType('application/x-ndjson; charset="utf-8"')).toBe("application/x-ndjson");
  });

  it("refuses a trace content type with a malformed parameter", () => {
    expect(traceContentType("text/plain; foo")).toBeUndefined();
    expect(traceContentType("text/plain;")).toBeUndefined();
    expect(traceContentType("text/plain; =utf-8")).toBeUndefined();
    expect(traceContentType('text/plain; charset="utf-8')).toBeUndefined();
  });

  it("still refuses other content types", () => {
    expect(traceContentType("text/html; charset=utf-8")).toBeUndefined();
  });
});
