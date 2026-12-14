// spec/operations/release.md, "Served bytes are verified against the deployment's own source"
import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { servedDifferences } from "../src/release/verify/served.vibe";

const citation = `spec/operations/release.md, "Served bytes are verified against the deployment's own source"`;

describe("servedDifferences", () => {
  it(`verifies served bytes only on a whole patience (${citation})`, async () => {
    const records = [{ path: "index.html", bytes: 1, sha256: "a".repeat(64) }];
    const answers = await Promise.all([Number.NaN, Number.POSITIVE_INFINITY, 0, 1.5].map((rounds) => Effect.runPromise(servedDifferences("https://example.com", records, "tok", { rounds, delaySeconds: 5 }))));
    assert.deepStrictEqual(answers, Array(4).fill([{ path: "index.html", answer: "an unusable verification patience" }]));
  });
});
