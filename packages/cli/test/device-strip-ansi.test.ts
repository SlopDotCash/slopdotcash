import { describe, expect, it } from "vitest";
import { stripAnsi } from "../src/commands/device.js";

describe("stripAnsi", () => {
  it("strips OSC hyperlink and title sequences", () => {
    const bel = "\u001b]8;;http://localhost:5173/\u0007http://localhost:5173/\u001b]8;;\u0007";
    const st = "\u001b]0;vite\u001b\\Local: http://localhost:5173/";
    expect(stripAnsi(bel)).toBe("http://localhost:5173/");
    expect(stripAnsi(st)).toBe("Local: http://localhost:5173/");
  });
  it("keeps stripping CSI colour sequences", () => {
    expect(stripAnsi("\u001b[32mready\u001b[0m")).toBe("ready");
  });
});
