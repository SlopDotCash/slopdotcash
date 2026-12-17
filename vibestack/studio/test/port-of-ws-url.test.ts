import { describe, expect, it } from "vitest";
import { portOfUrl } from "../src/device.ts";

describe("portOfUrl websocket urls", () => {
  it("gives ws and wss urls their default ports", () => {
    expect(portOfUrl("ws://localhost")).toBe(80);
    expect(portOfUrl("wss://localhost")).toBe(443);
    expect(portOfUrl("ws://localhost:5173")).toBe(5173);
    expect(portOfUrl("http://localhost")).toBe(80);
    expect(portOfUrl("https://localhost")).toBe(443);
    expect(portOfUrl("ftp://localhost")).toBeUndefined();
  });
});
