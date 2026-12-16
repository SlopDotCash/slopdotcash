import { describe, expect, it } from "vitest";
import { quoteCommandBin } from "../../util.ts";

describe("quoteCommandBin on Windows", () => {
  it("refuses a path holding a cmd metacharacter", () => {
    const platform = Object.getOwnPropertyDescriptor(process, "platform")!;
    Object.defineProperty(process, "platform", { value: "win32" });
    try {
      expect(quoteCommandBin("C:\\tools|evil\\vite.cmd")).toBeUndefined();
      expect(quoteCommandBin("C:\\tools<evil>\\vite.cmd")).toBeUndefined();
      expect(quoteCommandBin("C:\\tools!evil\\vite.cmd")).toBeUndefined();
      expect(quoteCommandBin("C:\\Program Files\\vite.cmd")).toBe('"C:\\Program Files\\vite.cmd"');
      expect(quoteCommandBin("C:\\tools\\vite.cmd")).toBe("C:\\tools\\vite.cmd");
    } finally {
      Object.defineProperty(process, "platform", platform);
    }
  });
});
