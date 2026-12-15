import { describe, expect, it } from "vitest";
import { isLoopbackHost } from "../../device-native.ts";

describe("isLoopbackHost", () => {
  it("reads localhost with its trailing dot and refuses an impossible 127 address", () => {
    expect(isLoopbackHost("localhost.")).toBe(true);
    expect(isLoopbackHost("127.999.0.1")).toBe(false);
    expect(isLoopbackHost("127.0.0.1")).toBe(true);
    expect(isLoopbackHost("[::1]")).toBe(true);
    expect(isLoopbackHost("example.com")).toBe(false);
  });
});
