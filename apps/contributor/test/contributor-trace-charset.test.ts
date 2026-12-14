// spec/contributor/traceServer.md, "The run, its intents, reservation, objects and events are separate records"
import { describe, expect, it } from "vitest";
import { traceContentType } from "../src/runs/validation.ts";

const citation = `spec/contributor/traceServer.md, "The run, its intents, reservation, objects and events are separate records"`;

describe("traceContentType", () => {
  it(`refuses a trace upload declaring another charset (${citation})`, () => {
    expect(["text/plain", "text/plain; charset=utf-8", 'application/x-ndjson; charset="UTF-8"', "text/plain; charset=latin1", "text/plain; charset=utf-8; charset=latin1", "text/plain; boundary=x", "text/html; charset=utf-8"].map((value) => traceContentType(value))).toEqual(["text/plain", "text/plain", "application/x-ndjson", undefined, undefined, undefined, undefined]);
  });
});
