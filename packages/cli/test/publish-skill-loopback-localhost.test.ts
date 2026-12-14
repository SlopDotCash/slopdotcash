import { describe, expect, test } from "vitest";
import { isLoopbackHostname } from "../src/commands/publishSkill.ts";

describe("publish-skill loopback hostname", () => {
  test("reads a name under .localhost as loopback", () => {
    for (const host of ["localhost", "registry.localhost", "a.b.localhost", "Registry.Localhost", "registry.localhost."]) {
      expect(isLoopbackHostname(host), host).toBe(true);
    }
  });

  test("keeps lookalike names and other hosts non-loopback", () => {
    for (const host of [".localhost", "localhost.evil.example", "evil-localhost.example", "example.com"]) {
      expect(isLoopbackHostname(host), host).toBe(false);
    }
    expect(isLoopbackHostname("127.0.0.1")).toBe(true);
    expect(isLoopbackHostname("127.0.0.2")).toBe(true);
    expect(isLoopbackHostname("128.0.0.1")).toBe(false);
  });
});
