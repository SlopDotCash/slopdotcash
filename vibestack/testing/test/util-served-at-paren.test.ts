import { describe, expect, it } from "vitest";
import { servedAt } from "../../util.ts";

describe("servedAt", () => {
  it("keeps a closing bracket the address itself opened", () => {
    expect(servedAt("Local: http://localhost:5173/wiki/Foo_(bar)")).toBe("http://localhost:5173/wiki/Foo_(bar)");
    expect(servedAt("(see http://localhost:5173/app).")).toBe("http://localhost:5173/app");
    expect(servedAt("Local: http://[::1]:5173/")).toBe("http://[::1]:5173/");
  });
});
