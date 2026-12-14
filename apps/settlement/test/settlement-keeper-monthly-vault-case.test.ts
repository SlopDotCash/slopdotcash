import fs from "node:fs";
import path from "node:path";
import { assert, describe, it } from "@effect/vitest";

// The published plan's vault is a plain string with no normalisation, so the same
// vault can arrive checksummed while the deployment spells it lowercase (or the
// reverse). Every other vault comparison in monthly.vibe goes through same();
// published() must too, or that month is refused as naming another deployment and
// never executes from its publication.
const source = fs.readFileSync(path.join(import.meta.dirname, "../src/keeper/monthly.vibe"), "utf8");

describe("keeper monthly published vault", () => {
  it("compares the published authorization vault case-insensitively", () => {
    const start = source.indexOf("effect function published");
    assert.notStrictEqual(start, -1);
    const section = source.slice(start, source.indexOf("\nexport function evmMonths", start));
    assert.include(section, "!same(value.plan.deployment.vault, deployment.vault)");
    assert.notInclude(section, "value.plan.deployment.vault !==");
    assert.include(source, "return left.toLowerCase() === right.toLowerCase()");
  });
});
