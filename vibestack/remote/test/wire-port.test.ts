import { describe, expect, it } from "vitest";
import { decodeFromBox } from "../wire.ts";

describe("wire port frames", () => {
  it("refuses a port outside 1-65535", () => {
    for (const port of [0, -1, 65536]) {
      expect(() => decodeFromBox(JSON.stringify({ n: 1, t: "port", port, open: true })), String(port)).toThrow();
    }
    expect(decodeFromBox(JSON.stringify({ n: 1, t: "port", port: 65535, open: true })))
      .toEqual({ n: 1, frame: { t: "port", port: 65535, open: true } });
    expect(decodeFromBox(JSON.stringify({ n: 2, t: "port", port: 3000, open: false })))
      .toEqual({ n: 2, frame: { t: "port", port: 3000, open: false } });
  });
});
