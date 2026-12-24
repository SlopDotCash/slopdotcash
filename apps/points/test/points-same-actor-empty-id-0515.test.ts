// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { sameActor } from "../src/kernels/scoring/selection.ts";

describe("same actor", () => {
  it("matches on a real id or a real login", () => {
    expect(sameActor({ id: "7", login: "alice", kind: "User" }, { id: "7", login: "alice-renamed", kind: "User" })).toBe(true);
    expect(sameActor({ id: "7", login: "Alice", kind: "User" }, { id: "9", login: "alice", kind: "User" })).toBe(true);
  });

  it("does not match two different actors who both lack an id or a login", () => {
    expect(sameActor({ id: "", login: "alice", kind: "User" }, { id: "", login: "bob", kind: "User" })).toBe(false);
    expect(sameActor({ id: " ", login: "alice", kind: "User" }, { id: " ", login: "bob", kind: "User" })).toBe(false);
    expect(sameActor({ id: "7", login: "", kind: "User" }, { id: "9", login: "", kind: "User" })).toBe(false);
    expect(sameActor({ id: "", login: "", kind: "User" }, { id: "", login: "", kind: "User" })).toBe(false);
  });
});
