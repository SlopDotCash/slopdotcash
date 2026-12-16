import { describe, expect, it } from "vitest";
import { renderTerminalQr } from "../../device-web.ts";

describe("renderTerminalQr", () => {
  it("keeps a four-module quiet zone", () => {
    const rows = renderTerminalQr("http://192.168.1.2:5173").split("\n");
    expect(rows[0]).toHaveLength(33);
    expect(rows[0]!.trim()).toBe("");
    expect(rows[1]!.trim()).toBe("");
    expect(rows.at(-1)!.trim()).toBe("");
    expect(rows.every((row) => row.startsWith("    ") && row.endsWith("    "))).toBe(true);
    expect(renderTerminalQr("x".repeat(200))).toBe("x".repeat(200));
  });
});
