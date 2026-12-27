// spec/points/seasons.md, "The model and client table counts the season's pull requests of counted projects with the merge-rate rules and credits merged Points to the declared models and clients"
import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import { admissionOf } from "../src/kernels/seasons.ts";

const row = { projectId: "alpha", revision: 1, manifestSha256: "", createdAt: "2026-12-01T00:00:00.000Z" };
const receiptFor = (repositories: unknown) => {
  const manifestText = JSON.stringify({ slopbot: { seasons: true }, repositories });
  const manifestSha256 = createHash("sha256").update(manifestText).digest("hex");
  return { row: { ...row, manifestSha256 }, receipt: { schemaVersion: "1", projectId: "alpha", revision: 1, manifestSha256, manifestText } };
};

describe("admissionOf repository claims", () => {
  test("a manifest claims each repository once, by id or alias, in any letter case", async () => {
    const honest = receiptFor([{ id: "owner/alpha", aliases: ["old-owner/alpha"] }, { id: "owner/beta" }]);
    await expect(admissionOf(honest.row, honest.receipt)).resolves.toMatchObject({ repositories: [{ id: "owner/alpha" }, { id: "owner/beta" }] });
    const aliasClash = receiptFor([{ id: "owner/alpha", aliases: ["Owner/Beta"] }, { id: "owner/beta" }]);
    await expect(admissionOf(aliasClash.row, aliasClash.receipt)).rejects.toThrow(/claims repository owner\/beta twice/);
    const repeated = receiptFor([{ id: "owner/alpha" }, { id: "OWNER/ALPHA" }]);
    await expect(admissionOf(repeated.row, repeated.receipt)).rejects.toThrow(RangeError);
    const padded = receiptFor([{ id: "owner/alpha" }, { id: " owner/alpha " }]);
    await expect(admissionOf(padded.row, padded.receipt)).rejects.toThrow(/claims repository owner\/alpha twice/);
    const empty = receiptFor([{ id: "  " }]);
    await expect(admissionOf(empty.row, empty.receipt)).rejects.toThrow(/empty repository/);
  });
});
