// spec/contributor/publication.md, "The server renders only template files whose bytes match the index digest"
import { describe, expect, it } from "vitest";
import { buildProjectPublication } from "../src/render/publication.ts";

const inputWith = (revision: number) =>
  ({
    index: { commit: "a".repeat(40) },
    fetched: new Map(),
    manifest: { id: "demo", skill: { sourcePath: "skills/project-contributor-template" }, contribution: {} },
    revision,
    manifestSha256: "b".repeat(64),
    generatedAt: "2026-12-17T00:00:00.000Z",
  }) as never;

describe("buildProjectPublication revision", () => {
  it("refuses a revision that is not a positive whole number", () => {
    for (const revision of [0, -1, 1.5, Number.NaN]) {
      expect(buildProjectPublication(inputWith(revision))).toEqual({ kind: "unavailable", problem: { reason: "revision" } });
    }
  });
});
