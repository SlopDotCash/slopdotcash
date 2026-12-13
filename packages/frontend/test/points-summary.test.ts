// spec/frontend/presentation.md, "Home shows the top ten public contributors only while the standings were collected within the last 36 hours"
import { assert, describe, it } from "@effect/vitest";
import { summaryValid } from "../src/reads/points.vibe";

const entry = (id: string, login: string, total: number) => ({ actor: { id, login }, total });
const summary = (contributors: ReturnType<typeof entry>[], totals: { contributors: number; points: number }) =>
  summaryValid({ contributors, totals } as never);

describe("points summary", () => {
  it("accepts each contributor once with totals over its list", () => {
    assert.strictEqual(summary([entry("1", "alice", 30), entry("2", "bob", 20)], { contributors: 2, points: 50 }), true);
    assert.strictEqual(summary([], { contributors: 0, points: 0 }), true);
  });

  it("refuses a repeated actor or a login repeated in another case", () => {
    assert.strictEqual(summary([entry("1", "alice", 30), entry("1", "alice2", 20)], { contributors: 2, points: 50 }), false);
    assert.strictEqual(summary([entry("1", "alice", 30), entry("2", "ALICE", 20)], { contributors: 2, points: 50 }), false);
  });

  it("refuses totals that do not match its list", () => {
    assert.strictEqual(summary([entry("1", "alice", 30)], { contributors: 2, points: 30 }), false);
    assert.strictEqual(summary([entry("1", "alice", 30)], { contributors: 1, points: 31 }), false);
  });
});
