// spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month"
import { describe, expect, it } from "vitest";
import { additionRefusal } from "../src/screens/setup/update/revision.ts";

const heading = "Appending a repository pauses the project and its work counts from next month";
const facts = { repository: "octo-org/extra", fork: false, archived: false } as Parameters<typeof additionRefusal>[0];

describe("Adding a repository at the twenty-repository bound", () => {
  it(`refuses the twenty-first repository (${heading})`, () => {
    expect(additionRefusal(facts, [], 20)).toBe("A project lists at most 20 repositories.");
    expect(additionRefusal(facts, [], 21)).toBe("A project lists at most 20 repositories.");
  });

  it(`still allows the twentieth repository (${heading})`, () => {
    expect(additionRefusal(facts, [], 19)).toBeUndefined();
    expect(additionRefusal(facts, ["octo-org/extra"], 19)).toBe("octo-org/extra is already listed.");
  });
});
