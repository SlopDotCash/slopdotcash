// spec/points/window.md, "Publication needs a verified complete census; a failure keeps the previous window"
import { expect, test } from "vitest";
import { sameActor } from "../src/client/snapshot/checks.vibe";

test('an actor whose login changed only in case is the same actor (spec/points/window.md, "Publication needs a verified complete census; a failure keeps the previous window")', () => {
  const before = { id: "U_1", login: "Alice", avatarUrl: "https://avatars.githubusercontent.com/u/1", url: "https://github.com/Alice", kind: "User" };
  const after = { ...before, login: "alice", url: "https://github.com/alice" };
  expect(sameActor(before, after)).toBe(true);
  expect(sameActor(before, { ...after, login: "bob", url: "https://github.com/bob" })).toBe(false);
});
