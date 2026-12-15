import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ProjectRecord } from "../../src/screens/projects/project.schema.ts";

const decode = Schema.decodeUnknownResult(ProjectRecord);
const project = (reward: Record<string, unknown>) => ({
  id: "project-1",
  slug: "acme-vault",
  name: "Acme Vault",
  description: "A vault for acme assets",
  status: "active",
  steward: { displayName: "Acme", github: { profileUrl: "https://github.com/acme" } },
  links: { repository: "https://github.com/acme/vault" },
  repositories: [],
  reward: { kind: "monthly-pool", monthlyCapMinor: "1000000", monthlyCapDisplay: "1 USDC", ...reward },
});

it("reads a project record whose reward and review budget name their monthly caps", () => {
  expect(Result.isSuccess(decode(project({})))).toBe(true);
  expect(
    Result.isSuccess(
      decode(project({ reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: "0.5 USDC" } })),
    ),
  ).toBe(true);
});

it("refuses a project record with an unnamed or padded monthly cap display", () => {
  for (const bad of ["", " ", " named", "named "]) {
    expect(Result.isSuccess(decode(project({ monthlyCapDisplay: bad })))).toBe(false);
    expect(
      Result.isSuccess(
        decode(project({ reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: bad } })),
      ),
    ).toBe(false);
  }
});
