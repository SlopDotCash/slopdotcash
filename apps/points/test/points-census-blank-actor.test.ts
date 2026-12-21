// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, test } from "vitest";
import { sameActor } from "../src/kernels/scoring/selection.ts";

const blank = { id: "", login: "", kind: "User" };
const blankBot = { id: "", login: "", kind: "Bot" };
const alice = { id: "U_alice", login: "Alice", kind: "User" };
const aliceCaseVariant = { id: "U_other", login: "alice", kind: "User" };
const aliceRenamed = { id: "U_alice", login: "renamed", kind: "User" };
const bob = { id: "U_bob", login: "bob", kind: "User" };

describe(`sameActor (spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons")`, () => {
  test("does not treat two blank actors as the same actor", () => {
    expect(sameActor(blank, blankBot)).toBe(false);
    expect(sameActor(blank, alice)).toBe(false);
    expect(sameActor(alice, blank)).toBe(false);
  });

  test("still matches a populated id even when the login changed", () => {
    expect(sameActor(alice, aliceRenamed)).toBe(true);
    expect(sameActor({ id: "U_alice", login: "", kind: "User" }, aliceRenamed)).toBe(true);
  });

  test("still matches a populated login case-insensitively", () => {
    expect(sameActor(alice, aliceCaseVariant)).toBe(true);
    expect(sameActor({ id: "", login: "alice", kind: "User" }, aliceCaseVariant)).toBe(true);
  });

  test("still tells different populated actors apart", () => {
    expect(sameActor(alice, bob)).toBe(false);
    expect(sameActor({ id: "U_alice", login: "", kind: "User" }, bob)).toBe(false);
  });
});
