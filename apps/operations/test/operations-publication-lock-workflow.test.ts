// spec/operations/publicationLock.md, "At most one run of an environment holds the lock, and health jobs never take it"
import { describe, expect, it } from "vitest";
import { declaredGroup } from "../src/publicationLock/group.vibe";

const citation = 'spec/operations/publicationLock.md, "At most one run of an environment holds the lock, and health jobs never take it"';

describe("declaredGroup", () => {
  it(`reads a workflow-level concurrency declaration for a job that declares none (${citation})`, () => {
    const workflow = [
      "concurrency:",
      "  group: slop-production",
      "  cancel-in-progress: false",
      "jobs:",
      "  deploy:",
      "    runs-on: ubuntu-24.04",
    ].join("\n");
    expect(declaredGroup(workflow, "deploy")).toEqual({ group: "slop-production", cancelInProgress: "false" });
  });

  it(`a job declaration still wins over the workflow declaration (${citation})`, () => {
    const workflow = [
      "concurrency:",
      "  group: slop-production",
      "  cancel-in-progress: false",
      "jobs:",
      "  deploy:",
      "    concurrency:",
      "      group: other-group",
      "      cancel-in-progress: true",
      "    runs-on: ubuntu-24.04",
    ].join("\n");
    expect(declaredGroup(workflow, "deploy")).toEqual({ group: "other-group", cancelInProgress: "true" });
  });

  it(`a group without cancel-in-progress does not cancel (${citation})`, () => {
    const workflow = [
      "jobs:",
      "  deploy:",
      "    concurrency:",
      "      group: slop-production",
      "    runs-on: ubuntu-24.04",
    ].join("\n");
    expect(declaredGroup(workflow, "deploy")).toEqual({ group: "slop-production", cancelInProgress: "false" });
  });
});
