import { expect, it } from "vitest";
import { parseSseStream } from "../verify.ts";

it("reads a captured stream that starts with a BOM or ends its lines with CR", () => {
  expect(parseSseStream("\uFEFFdata: {\"a\":1}\n\n")).toEqual([{ data: { a: 1 } }]);
  expect(parseSseStream("event: x\rdata: hello\r\rdata: world\r\r")).toEqual([
    { event: "x", data: "hello" },
    { data: "world" },
  ]);
  expect(parseSseStream("id: a\0b\ndata: hi\n\n")).toEqual([{ data: "hi" }]);
  expect(parseSseStream("id: 7\r\ndata: hi\r\n\r\n")).toEqual([{ id: "7", data: "hi" }]);
});
