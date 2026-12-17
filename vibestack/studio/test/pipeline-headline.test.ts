import { describe, expect, it } from "vitest";
import { pipelineHeadline } from "../src/page/TopBar.tsx";

describe("pipelineHeadline", () => {
  it("shows a bad step even while another step runs", () => {
    const steps = [
      { name: "Check", state: "bad", count: 1, label: "Check failed" },
      { name: "Build", state: "running", count: 0, label: "Building" },
    ] as never[];
    expect(pipelineHeadline(steps)).toEqual({ text: "Check failed", state: "bad" });
  });
});
