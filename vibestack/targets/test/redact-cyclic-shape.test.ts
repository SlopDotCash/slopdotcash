import { describe, expect, it } from "vitest";
import { assertNoSecrets, findSecrets, isResponseShapeLike, isShapeNodeLike } from "../../redact.ts";

describe("shape descriptors of recursive types", () => {
  it("reads a cyclic descriptor instead of recursing into it forever", () => {
    const tree: Record<string, unknown> = { kind: "object", fields: { value: { kind: "number" } } };
    (tree.fields as Record<string, unknown>).next = tree;
    expect(isShapeNodeLike(tree)).toBe(true);
    expect(isResponseShapeLike({ status: 200, contentType: "application/json", body: tree })).toBe(true);
    expect(findSecrets({ shape: tree })).toEqual([]);
    expect(() => assertNoSecrets({ shape: tree })).not.toThrow();
  });

  it("still refuses a cyclic value that is not a descriptor, and still finds secrets beside one", () => {
    const bad: Record<string, unknown> = { kind: "array", extra: true };
    bad.item = bad;
    expect(isShapeNodeLike(bad)).toBe(false);

    const tree: Record<string, unknown> = { kind: "array" };
    tree.item = tree;
    expect(findSecrets({ shape: tree, password: "hunter2" }).map((match) => match.path)).toEqual(["$.password"]);
  });

  it("reads an acyclic descriptor, shared subnodes and all, as before", () => {
    const leaf = { kind: "string" };
    expect(isShapeNodeLike({ kind: "object", fields: { a: leaf, b: leaf } })).toBe(true);
    expect(isShapeNodeLike({ kind: "object", fields: { a: { kind: "string", value: "x" } } })).toBe(false);
  });
});
