import { describe, expect, it } from "vitest";
import { formatSseFrame } from "../server.ts";

describe("formatSseFrame", () => {
  it("a newline in the id or event cannot forge another frame", () => {
    const frame = formatSseFrame({ id: "1\n\ndata: forged", event: "x\rdata: forged2", data: "a\rb" });
    expect(frame).toBe("id: 1data: forged\nevent: xdata: forged2\ndata: a\ndata: b\n\n");
    expect(formatSseFrame({ id: "7", event: "tick", data: "hi\nthere" })).toBe(
      "id: 7\nevent: tick\ndata: hi\ndata: there\n\n",
    );
  });
});
