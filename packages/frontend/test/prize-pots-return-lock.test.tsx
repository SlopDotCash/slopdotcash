// spec/contracts/evmPrize.md, "The sponsor withdraws nothing while the pot is locked"
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { prizePots } from "../src/screens/public/terms/prize-pots.tsx";

const text = renderToStaticMarkup(<>{prizePots.body}</>)
  .replace(/<[^>]+>/g, " ")
  .replace(/\s+/g, " ");

describe("prize pots page return lock", () => {
  it("holds an uncommitted split pot until 90 days after the window ends (spec/contracts/evmPrize.md, \"The sponsor withdraws nothing while the pot is locked\")", () => {
    expect(text).toContain("split has not been committed");
    expect(text).toContain("90 days after the window ends");
    expect(text).not.toContain("Money left over after the payout deadline goes back to you");
  });
});
