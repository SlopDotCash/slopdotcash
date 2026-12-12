import { describe, expect, it } from "vitest";
import { formatSseFrame } from "../server.ts";

describe("formatSseFrame", () => {
  it("keeps id and event on their own lines", () => {
    expect(formatSseFrame({ id: "1\ndata: injected", event: "msg\r\ndata: also", data: "hello" }))
      .toBe("id: 1 data: injected\nevent: msg data: also\ndata: hello\n\n");
  });

  it("splits data on a lone carriage return, which a client also reads as a line end", () => {
    expect(formatSseFrame({ data: "a\rb" })).toBe("data: a\ndata: b\n\n");
    expect(formatSseFrame({ data: "a\r\nb\nc" })).toBe("data: a\ndata: b\ndata: c\n\n");
  });
});
