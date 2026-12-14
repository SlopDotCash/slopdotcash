import { describe, expect, it } from "vitest";
import { admission } from "../../gen/admits.ts";
import type { Types } from "../../gen/types.ts";

const name = (n: string) => ({ kind: "name", name: n });
const app = (opcode: string, ...args: unknown[]) => ({ kind: "app", opcode, args });
const set = (...args: unknown[]) => app("Set", ...args);
const staff = set(name("Alice"), name("Bob"), name("Carol"));
const allowed = set(name("Alice"), name("Carol"));
const guard = (guardName: string, condition: unknown) => ({
  name: guardName,
  expr: { params: [{ name: "by" }], expr: condition },
});
const transition = (step: string, guardName: string) => ({
  name: step, params: [], guard: guardName, guardParams: ["by"], emits: false,
});
const types = {
  resolve: () => ({ kind: "sum" }),
  fields: () => [{ fieldName: "Alice" }, { fieldName: "Bob" }, { fieldName: "Carol" }],
  tagged: () => false,
} as unknown as Types;

describe("admission set operations", () => {
  it("reads exclude, intersect, subseteq and size in a sender guard", () => {
    const table = admission(
      [transition("exclude", "canExclude"), transition("intersect", "canIntersect"),
        transition("subseteq", "canSubseteq"), transition("size", "canSize")],
      { kind: "const", name: "Sender" },
      [guard("canExclude", app("contains", app("exclude", staff, set(name("Bob"))), name("by"))),
        guard("canIntersect", app("contains", app("intersect", staff, allowed), name("by"))),
        guard("canSubseteq", app("subseteq", set(name("by")), allowed)),
        guard("canSize", app("eq", app("size", set(name("by"), name("Alice"))), { kind: "int", value: 2 }))],
      [],
      new Set(["Alice", "Bob", "Carol"]),
      types,
    );
    expect(table?.steps).toEqual([
      { name: "exclude", admitted: ["Alice", "Carol"], exact: true },
      { name: "intersect", admitted: ["Alice", "Carol"], exact: true },
      { name: "subseteq", admitted: ["Alice", "Carol"], exact: true },
      { name: "size", admitted: ["Bob", "Carol"], exact: true },
    ]);
  });
});
