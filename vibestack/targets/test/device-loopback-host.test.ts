import { expect, it } from "vitest";
import { isLoopbackHost } from "../../device.ts";

it("reads a loopback host as loopback and an unbindable 127 address as not", () => {
  expect(isLoopbackHost("localhost.")).toBe(true);
  expect(isLoopbackHost(new URL("http://localhost.:5173/").hostname)).toBe(true);
  expect(isLoopbackHost("127.999.1.1")).toBe(false);
  expect(isLoopbackHost("127.0.0.256")).toBe(false);
  expect(isLoopbackHost("127.0.0.1")).toBe(true);
  expect(isLoopbackHost("127.1.2.3")).toBe(true);
  expect(isLoopbackHost("localhost")).toBe(true);
  expect(isLoopbackHost("[::1]")).toBe(true);
  expect(isLoopbackHost("0.0.0.0")).toBe(false);
  expect(isLoopbackHost("192.168.1.42")).toBe(false);
});
