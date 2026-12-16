import { describe, expect, it } from "vitest";
import { decodeFromBox } from "../wire.ts";

const portFrame = (port: number) => JSON.stringify({ n: 1, t: "port", port, open: true });

describe("decodeFromBox port frames", () => {
  it("accepts a real port", () => {
    expect(decodeFromBox(portFrame(5173))).toEqual({ n: 1, frame: { t: "port", port: 5173, open: true } });
    expect(decodeFromBox(portFrame(65535))).toEqual({ n: 1, frame: { t: "port", port: 65535, open: true } });
  });
  it("refuses a port outside 1-65535", () => {
    expect(() => decodeFromBox(portFrame(0))).toThrow();
    expect(() => decodeFromBox(portFrame(-1))).toThrow();
    expect(() => decodeFromBox(portFrame(65536))).toThrow();
  });
});
