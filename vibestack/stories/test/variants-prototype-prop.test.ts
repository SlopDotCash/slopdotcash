import { describe, expect, it } from "vitest";
import { plan } from "../variants.ts";

const found = (meta?: unknown) =>
  ({
    name: "Widget",
    file: "src/Widget.tsx",
    line: 1,
    description: "",
    package: "@fixture/kit",
    props: [
      { name: "toString", kind: "string", required: true },
      { name: "constructor", kind: "boolean", required: true },
      { name: "label", kind: "string", required: true },
    ],
    ...(meta ? { meta } : {}),
    design: [],
    inherited: [],
  }) as Parameters<typeof plan>[0];

describe("plan", () => {
  it("gives a required prop named for a prototype member a story value", () => {
    const planned = plan(found(), 12);
    expect(planned.catalog[0]?.args).toEqual({ toString: "To String", constructor: false, label: "Label" });
    expect(planned.base).toContain("toString:");
  });

  it("still lets metadata args give that prop its value", () => {
    const planned = plan(
      found({
        file: "src/Widget.meta.ts",
        args: { toString: "Given" },
        examples: {},
        states: {},
        bounds: {},
        open: false,
        decorator: false,
        play: [],
        extra: [],
      }),
      12,
    );
    expect(planned.catalog[0]?.args).toMatchObject({ toString: "Given", constructor: false, label: "Label" });
  });
});
