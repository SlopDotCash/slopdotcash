import { describe, expect, it } from "vitest";
import { shellQuoteArg } from "../../targets/shared.ts";

describe("shellQuoteArg", () => {
  it("quotes a Windows direct-command word the way cmd.exe reads it", () => {
    const win = (arg: string) => shellQuoteArg(arg, "win32");
    expect(win("C:\\Users\\me\\target\\debug\\app.exe")).toBe("C:\\Users\\me\\target\\debug\\app.exe");
    expect(win("C:\\Users\\Tom & Jerry\\app.exe")).toBe('"C:\\Users\\Tom & Jerry\\app.exe"');
    expect(win("C:\\a&b\\app.exe")).toBe('"C:\\a&b\\app.exe"');
    expect(win("--label=%PATH%")).toBe('"--label="^%"PATH"^%""');
    expect(win("a^b|c<d>e")).toBe('"a^b|c<d>e"');
    expect(win("C:\\Program Files (x86)\\app.exe")).toBe('"C:\\Program Files (x86)\\app.exe"');
    expect(win("c:\\my dir\\")).toBe('"c:\\my dir\\\\"');
    expect(win('say "hi"')).toBe('"say \\"hi\\""');
    expect(win("")).toBe('""');
    expect(win("bad\narg")).toBeUndefined();
    expect(win("bad\rarg")).toBeUndefined();
    expect(win("bad\0arg")).toBeUndefined();
  });

  it("keeps POSIX quoting as it was", () => {
    expect(shellQuoteArg("/home/me/target/debug/app", "linux")).toBe("/home/me/target/debug/app");
    expect(shellQuoteArg("/home/Tom & Jerry/app", "linux")).toBe("'/home/Tom & Jerry/app'");
    expect(shellQuoteArg("it's", "darwin")).toBe("'it'\\''s'");
    expect(shellQuoteArg("", "linux")).toBe("''");
  });
});
