import { describe, expect, it } from "vitest";
import { reviewSuppression } from "../src/kernels/acceptedWork.ts";
const revision = (id: string, category: string, amount: number) => ({
  award: { actor: { id, login: "" }, category, amount, sourceUrl: "review-1" },
});
describe("review suppression", () => {
  it("blank actors do not suppress a review", () => {
    const suppressed = reviewSuppression([revision(" ", "evaluated-contribution", 10)] as never, (url) => url);
    expect(suppressed(revision(" ", "substantive-review", 10).award as never)).toBe(false);
    const nanSuppressed = reviewSuppression([revision("actor-1", "evaluated-contribution", Number.NaN)] as never, (url) => url);
    expect(nanSuppressed(revision("actor-1", "substantive-review", 10).award as never)).toBe(false);
  });
  it("a named evaluated actor still suppresses its review", () => {
    const suppressed = reviewSuppression([revision("actor-1", "evaluated-contribution", 10)] as never, (url) => url);
    expect(suppressed(revision("actor-1", "substantive-review", 10).award as never)).toBe(true);
  });
});
