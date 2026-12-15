import { describe, expect, it } from "vitest";
import { parseSseStream } from "../verify.ts";

describe("parseSseStream", () => {
  it("parses frames separated by carriage returns", () => {
    expect(parseSseStream('event: message\rdata: {"a":1}\r\rdata: [DONE]\r\r')).toEqual([
      { event: "message", data: { a: 1 } },
      { data: "[DONE]" },
    ]);
  });

  it("parses LF and CRLF frames as before", () => {
    const expected = [
      { event: "message", data: { a: 1 } },
      { data: "[DONE]" },
    ];
    expect(parseSseStream('event: message\ndata: {"a":1}\n\ndata: [DONE]\n\n')).toEqual(expected);
    expect(parseSseStream('event: message\r\ndata: {"a":1}\r\n\r\ndata: [DONE]\r\n\r\n')).toEqual(expected);
  });
});
