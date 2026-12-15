import { describe, expect, it } from "vitest";
import { formatSseFrame } from "../server.ts";

describe("formatSseFrame", () => {
  it("does not let a carriage return or newline forge or swallow frame lines", () => {
    expect(formatSseFrame({ id: "1\n2", event: "x\ndata: forged", data: "a\rb" })).toBe(
      "id: 1 2\nevent: x data: forged\ndata: a\ndata: b\n\n",
    );
    expect(formatSseFrame({ event: "ok", data: "hi" })).toBe("event: ok\ndata: hi\n\n");
  });
});
