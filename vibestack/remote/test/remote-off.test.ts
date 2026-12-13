import { describe, expect, it } from "vitest";
import { remoteOff } from "../machine.ts";

describe("remoteOff", () => {
  it("reads the off switch in any letter case, padded or not", () => {
    expect(remoteOff({ VIBESTACK_REMOTE: "OFF" })).toBe(true);
    expect(remoteOff({ VIBESTACK_REMOTE: " off " })).toBe(true);
    expect(remoteOff({ VIBESTACK_REMOTE: "False" })).toBe(true);
    expect(remoteOff({ VIBESTACK_REMOTE: "on" })).toBe(false);
    expect(remoteOff({ PATH: "" })).toBe(false);
  });
});
