import { describe, expect, it } from "vitest";
import { addressOf } from "../boat.ts";

describe("addressOf", () => {
  it("does not take a port outside 1-65535 as an SSH address", () => {
    expect(addressOf({ sshEndpoint: "box.example:99999", ip: "10.0.0.2" })).toEqual({ host: "10.0.0.2", port: null });
    expect(addressOf({ sshEndpoint: "box.example:0" })).toBeNull();
    expect(addressOf({ sshEndpoint: "[::1]:2222" })).toEqual({ host: "::1", port: 2222 });
    expect(addressOf({ sshEndpoint: "[::1]" })).toEqual({ host: "::1", port: null });
  });
});
