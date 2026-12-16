import { describe, expect, it } from "vitest";
import { messageTextOf } from "../src/components/Field.tsx";
describe("field message", () => {
  it("a blank message describes nothing", () => {
    expect(messageTextOf("")).toBeUndefined();
    expect(messageTextOf("  ")).toBeUndefined();
    expect(messageTextOf(undefined)).toBeUndefined();
  });
  it("a named message stands", () => {
    expect(messageTextOf("Required")).toBe("Required");
  });
});
