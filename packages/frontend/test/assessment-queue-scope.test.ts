// spec/slopbot/assessmentInbox.md, "A read captures its actor, project scope and exact registry binding"
import { assert, describe, it } from "@effect/vitest"
import { queueValid } from "../src/flows/account/assessments.vibe"

const item = (projectId: string, pullRequest: number) => ({
  projectId,
  projectName: projectId,
  repository: "example/widgets",
  pullRequest,
  since: "2026-12-01T00:00:00.000Z",
  retryAt: null,
  running: false,
})
const queue = (items: ReturnType<typeof item>[], next: string | null = null) => ({ recipientGithubId: "github:101", items, next }) as never

describe("assessment queue scope", () => {
  it("accepts a scoped ordered page and an unscoped page", () => {
    assert.strictEqual(queueValid(queue([item("alpha", 1), item("alpha", 2)]), "alpha", null), true)
    assert.strictEqual(queueValid(queue([item("alpha", 1), item("beta", 1)]), null, null), true)
  })
  it("rejects items outside the project asked for", () => {
    assert.strictEqual(queueValid(queue([item("alpha", 1), item("beta", 1)]), "alpha", null), false)
  })
  it("rejects duplicates and out-of-order items", () => {
    assert.strictEqual(queueValid(queue([item("alpha", 1), item("alpha", 1)]), "alpha", null), false)
    assert.strictEqual(queueValid(queue([item("alpha", 2), item("alpha", 1)]), "alpha", null), false)
  })
  it("rejects a next cursor on a short page or naming another last item", () => {
    assert.strictEqual(queueValid(queue([item("alpha", 1)], JSON.stringify(["alpha", 7, 1])), "alpha", null), false)
    const full = Array.from({ length: 25 }, (_, i) => item("alpha", i + 1))
    assert.strictEqual(queueValid(queue(full, JSON.stringify(["alpha", 7, 24])), "alpha", null), false)
    assert.strictEqual(queueValid(queue(full, JSON.stringify(["alpha", 7, 25])), "alpha", null), true)
  })
  it("rejects a page starting before its cursor, a cursor from another project, and non-positive cursor ids", () => {
    assert.strictEqual(queueValid(queue([item("alpha", 2)]), "alpha", JSON.stringify(["alpha", 7, 5])), false)
    assert.strictEqual(queueValid(queue([item("beta", 1)]), "beta", JSON.stringify(["alpha", 7, 1])), false)
    assert.strictEqual(queueValid(queue([item("alpha", 2)]), "alpha", JSON.stringify(["alpha", 0, 1])), false)
    assert.strictEqual(queueValid(queue([item("alpha", 2)]), "alpha", JSON.stringify(["alpha", 7, -1])), false)
    const full = Array.from({ length: 25 }, (_, i) => item("alpha", i + 1))
    assert.strictEqual(queueValid(queue(full, JSON.stringify(["alpha", 0, 25])), "alpha", null), false)
  })
  it("rejects a page repeating its cursor", () => {
    const cursor = JSON.stringify(["alpha", 7, 1])
    assert.strictEqual(queueValid(queue([item("alpha", 1)]), "alpha", cursor), false)
    assert.strictEqual(queueValid(queue([item("alpha", 2)]), "alpha", cursor), true)
  })
})
