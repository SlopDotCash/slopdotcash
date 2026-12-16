import { describe, expect, it } from "vitest";
import { remoteOff, REMOTE_OFF_PATH } from "../machine.ts";

describe("remoteOff", () => {
  it("recognizes uppercase, padded and blank VIBESTACK_REMOTE", () => {
    expect(remoteOff({ VIBESTACK_REMOTE: "OFF" })).toBe(true);
    expect(remoteOff({ VIBESTACK_REMOTE: " off " })).toBe(true);
    expect(remoteOff({ VIBESTACK_REMOTE: "", PATH: `/usr/bin:${REMOTE_OFF_PATH}` })).toBe(true);
    expect(remoteOff({ VIBESTACK_REMOTE: "on", PATH: REMOTE_OFF_PATH })).toBe(false);
    expect(remoteOff({ PATH: "/usr/bin" })).toBe(false);
  });
});
