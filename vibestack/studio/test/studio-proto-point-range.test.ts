import { describe, expect, it } from "vitest";
import { parseProtoMessage } from "../src/page/studio.ts";

describe("parseProtoMessage", () => {
  it("a pick outside the prototype is not a percent point", () => {
    expect(parseProtoMessage({ type: "vs-proto:pick", token: "t", file: "a.html", xy: [150, 50] })).toBeUndefined();
    expect(parseProtoMessage({ type: "vs-proto:pick", token: "t", file: "a.html", xy: [50, -1] })).toBeUndefined();
    expect(parseProtoMessage({ type: "vs-proto:pick", token: "t", file: "a.html", xy: [0, 100] })).toBeDefined();
  });
});
