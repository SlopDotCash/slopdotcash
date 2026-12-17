import { describe, expect, it } from "vitest";
import { shellQuoteArg } from "../shared.ts";
describe("shellQuoteArg", () => {
  it("keeps an empty argument present", () => {
    expect(shellQuoteArg("")).toBe(process.platform === "win32" ? '""' : "''");
  });
  it("leaves plain arguments and quotes spaces as before", () => {
    expect(shellQuoteArg("build")).toBe("build");
    if (process.platform !== "win32") expect(shellQuoteArg("a b")).toBe("'a b'");
  });
});
