import { describe, expect, it } from "vitest";
import { parseSseStream } from "../verify.ts";

describe("parseSseStream", () => {
  it("an event stream separated by carriage returns alone still yields its frames", () => {
    expect(parseSseStream("data: one\r\rdata: two\r\r").map((frame) => frame.data)).toEqual(["one", "two"]);
    expect(parseSseStream("data: one\r\n\r\ndata: two\n\n").map((frame) => frame.data)).toEqual(["one", "two"]);
  });
});
