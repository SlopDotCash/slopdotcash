import { describe, expect, it } from "vitest";
import { profile, profiles } from "../profile.ts";

describe("profile", () => {
  it("reads an unknown profile name as the normal profile", () => {
    expect(profile("toString" as never)).toBe(profiles.normal);
    expect(profile("nightlyy" as never)).toBe(profiles.normal);
  });
  it("still reads the named profiles", () => {
    expect(profile()).toBe(profiles.normal);
    expect(profile("nightly")).toBe(profiles.nightly);
  });
});
