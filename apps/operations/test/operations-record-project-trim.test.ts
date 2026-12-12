// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateProject } from "../src/release/record/agg.ts";

describe("aggregateProject identity fields", () => {
  it("publishes a padded project id, name and status trimmed", () => {
    const project = aggregateProject({ id: " eliza ", name: " Eliza ", status: " active " });
    expect(project.id).toBe("eliza");
    expect(project.name).toBe("Eliza");
    expect(project.status).toBe("active");
  });

  it("leaves plain fields unchanged", () => {
    const project = aggregateProject({ id: "slop", name: "Slop", status: "paused" });
    expect(project).toMatchObject({ id: "slop", name: "Slop", status: "paused" });
  });
});
