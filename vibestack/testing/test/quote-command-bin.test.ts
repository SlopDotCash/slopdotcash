import { describe, expect, it } from "vitest";
import { quoteCommandBin } from "../../util.ts";

describe("quoteCommandBin on Windows", () => {
  it("refuses NTFS-legal paths holding shell breakers, keeps plain and spaced paths", () => {
    const platform = Object.getOwnPropertyDescriptor(process, "platform");
    Object.defineProperty(process, "platform", { value: "win32" });
    try {
      for (const bin of ["C:\\tools(v2)\\vite.exe", "C:\\a;b\\vite.exe", "C:\\a'b\\vite.exe", "C:\\a$b\\vite.exe", "C:\\a`b\\vite.exe", "C:\\a,b\\vite.exe", "C:\\a=b\\vite.exe"]) {
        expect(quoteCommandBin(bin)).toBeUndefined();
      }
      expect(quoteCommandBin("C:\\tools\\vite.exe")).toBe("C:\\tools\\vite.exe");
      expect(quoteCommandBin("C:\\Program Files\\vite.exe")).toBe('"C:\\Program Files\\vite.exe"');
    } finally {
      if (platform) Object.defineProperty(process, "platform", platform);
    }
  });
});
