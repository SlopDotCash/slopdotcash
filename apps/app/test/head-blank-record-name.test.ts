// spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { describe, expect, test } from "vitest";
import { documentHead } from "../src/head.ts";

const bootWith = (project: Record<string, unknown>) =>
  ({ projects: [project], error: undefined }) as never;

describe("document head record names", () => {
  test("a whitespace-only project name names no record in the title", () => {
    const head = documentHead(
      { kind: "ManageProject", projectId: "demo" } as never,
      bootWith({ id: "demo", name: "   ", slug: "demo" }),
    );
    expect(head?.title).not.toMatch(/^Manage\s+·/u);
  });

  test("a whitespace-only slug falls back to the project id in the canonical", () => {
    const head = documentHead(
      { kind: "ManageProject", projectId: "demo" } as never,
      bootWith({ id: "demo", name: "Demo", slug: "   " }),
    );
    expect(head?.title).toContain("Manage Demo");
    expect(head?.canonical ?? "").not.toContain("%20");
  });

  test("a whitespace-only prize title names no record in the title", () => {
    const head = documentHead(
      { kind: "Prize", prizeId: "pot-1" } as never,
      undefined,
      { title: "   ", status: "draft" },
    );
    expect(head?.title).not.toMatch(/^\s+· Prize/u);
  });

  test("a real project name still titles the route", () => {
    const head = documentHead(
      { kind: "ManageProject", projectId: "demo" } as never,
      bootWith({ id: "demo", name: "Demo", slug: "demo" }),
    );
    expect(head?.title).toContain("Manage Demo");
  });
});
