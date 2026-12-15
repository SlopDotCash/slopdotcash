import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { FundingProject } from "../../src/screens/funding/vault/project.schema.ts";

const decode = Schema.decodeUnknownResult(FundingProject);
const project = (patch: unknown) => ({ id: "demo", slug: "demo", reward: { kind: "monthly-pool" }, ...(patch as object) });

it("reads a funding project that names its id and slug", () => {
  expect(Result.isSuccess(decode(project({})))).toBe(true);
});

it("refuses a funding project with a blank or padded id or slug", () => {
  for (const field of ["id", "slug"] as const) {
    for (const bad of ["", " ", " demo", "demo ", 42, null]) {
      expect(Result.isSuccess(decode(project({ [field]: bad })))).toBe(false);
    }
  }
});
