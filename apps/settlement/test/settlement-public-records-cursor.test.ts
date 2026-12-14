// spec/settlement/publicRecords.md, "Public vault payments are paged at most 100 per page under a frozen upper bound"
import { assert, describe, it } from "@effect/vitest";
import { cursorOf } from "../src/public/records.vibe";

describe("cursorOf", () => {
  it('refuses a cursor that names after or through more than once instead of paging from the first value (spec/settlement/publicRecords.md, "Public vault payments are paged at most 100 per page under a frozen upper bound")', () => {
    assert.deepStrictEqual(cursorOf(new URLSearchParams("after=1&through=10")), { after: 1, through: 10 });
    assert.deepStrictEqual(cursorOf(new URLSearchParams("")), { after: 0, through: undefined });
    assert.strictEqual(cursorOf(new URLSearchParams("after=1&after=99&through=10")), undefined);
    assert.strictEqual(cursorOf(new URLSearchParams("after=1&through=10&through=100")), undefined);
    assert.strictEqual(cursorOf(new URLSearchParams("through=10&through=10")), undefined);
  });
});
