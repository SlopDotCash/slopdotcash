// spec/frontend/recordPages.md, "A member's row shows their name only when they chose to be named, and every other row is unnamed and still counted"
import { assert, describe, it } from "@effect/vitest"
import { earningsBoardNamesValid } from "../src/reads/earningsBoard.vibe"

describe("earnings board names", () => {
  it("accepts each member named once", () => {
    assert.strictEqual(earningsBoardNamesValid({ members: [{ actor: "101", login: "Alice" }, { actor: "102", login: "bob-2" }] }), true)
    assert.strictEqual(earningsBoardNamesValid({ members: [] }), true)
  })
  it("rejects more than 10000 consenting members", () => {
    const members = Array.from({ length: 10001 }, (_, i) => ({ actor: String(i + 1), login: `user-${i}` }))
    assert.strictEqual(earningsBoardNamesValid({ members }), false)
  })
  it("rejects duplicate actors and case-insensitive duplicate logins", () => {
    assert.strictEqual(earningsBoardNamesValid({ members: [{ actor: "101", login: "alice" }, { actor: "101", login: "bob" }] }), false)
    assert.strictEqual(earningsBoardNamesValid({ members: [{ actor: "101", login: "Alice" }, { actor: "102", login: "alice" }] }), false)
  })
  it("rejects invalid actors and logins", () => {
    for (const actor of ["", "0", "-1", "1.5", " 101"]) assert.strictEqual(earningsBoardNamesValid({ members: [{ actor, login: "alice" }] }), false, actor)
    for (const login of ["", "-alice", "alice-", "al--ice", "al ice", "alice!"]) assert.strictEqual(earningsBoardNamesValid({ members: [{ actor: "101", login }] }), false, login)
  })
})
