import { describe, expect, test } from "vitest";
import { isLoopbackHost } from "../src/commands/device.ts";

describe("isLoopbackHost", () => {
  test("reads localhost subdomains as loopback", () => {
    expect(isLoopbackHost("localhost")).toBe(true);
    expect(isLoopbackHost("app.localhost")).toBe(true);
    expect(isLoopbackHost("APP.LOCALHOST")).toBe(true);
    expect(isLoopbackHost("app.localhost.")).toBe(true);
    expect(isLoopbackHost("127.0.0.2")).toBe(true);
  });

  test("keeps lookalike and public hosts non-loopback", () => {
    expect(isLoopbackHost(".localhost")).toBe(false);
    expect(isLoopbackHost("localhost.evil.example")).toBe(false);
    expect(isLoopbackHost("notlocalhost")).toBe(false);
    expect(isLoopbackHost("example.com")).toBe(false);
  });
});
