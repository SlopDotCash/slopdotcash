import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { stackProblems } from "../../doctor.ts";

function rootWith(workspace: string, dependencies: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-catalog-flow-"));
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ dependencies }));
  fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), workspace);
  return root;
}

describe("stackProblems catalog pins", () => {
  it("flags an old major pinned by a flow-style catalog", () => {
    const root = rootWith("catalog: { tailwindcss: ^3.4.0 }\n", { tailwindcss: "catalog:" });
    expect(stackProblems(root).some((problem) => problem.includes("tailwindcss"))).toBe(true);
  });

  it("flags an old major pinned by a flow-style named catalog", () => {
    const root = rootWith("catalogs: { legacy: { tailwindcss: ^3.4.0 } }\n", { tailwindcss: "catalog:legacy" });
    expect(stackProblems(root).some((problem) => problem.includes("tailwindcss"))).toBe(true);
  });

  it("keeps the normal cases unchanged", () => {
    const block = rootWith("catalog:\n  tailwindcss: ^4.0.0\n", { tailwindcss: "catalog:" });
    expect(stackProblems(block).some((problem) => problem.includes("tailwindcss"))).toBe(false);
    const flow = rootWith("catalog: { tailwindcss: ^4.0.0 }\n", { tailwindcss: "catalog:" });
    expect(stackProblems(flow).some((problem) => problem.includes("tailwindcss"))).toBe(false);
  });

  it("flags an old major pinned by a multi-line flow catalog", () => {
    const root = rootWith("catalog: {\n  tailwindcss: ^3.4.0,\n}\n", { tailwindcss: "catalog:" });
    expect(stackProblems(root).some((problem) => problem.includes("tailwindcss"))).toBe(true);
    const named = rootWith("catalogs: {\n  legacy: { tailwindcss: ^3.4.0 },\n}\n", { tailwindcss: "catalog:legacy" });
    expect(stackProblems(named).some((problem) => problem.includes("tailwindcss"))).toBe(true);
  });

  it("flags an old major pinned by a named flow entry under a block catalogs", () => {
    const root = rootWith("catalogs:\n  legacy: { '@scope/pkg': \"^3.0.0\", tailwindcss: ^3.4.0 }\n", { tailwindcss: "catalog:legacy" });
    expect(stackProblems(root).some((problem) => problem.includes("tailwindcss"))).toBe(true);
  });
});
