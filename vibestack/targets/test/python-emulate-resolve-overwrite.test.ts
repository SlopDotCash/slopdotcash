import { describe, expect, it } from "vitest";
import { pythonEmulateModule } from "../../gen/python.ts";
describe("pythonEmulateModule service urls", () => {
  it("does not overwrite resolve_service_url or a sibling service", () => {
    const out = pythonEmulateModule([
      { service: "resolveService", kind: "http", baseUrlEnv: "" },
      { service: "foo-bar", kind: "http", baseUrlEnv: "" },
      { service: "foo_bar", kind: "http", baseUrlEnv: "" },
    ] as any);
    expect(out.match(/^def resolve_service_url\(/gm)).toHaveLength(1);
    expect(out).toContain("def resolve_service_url_2(");
    expect(out).toContain("def foo_bar_url(");
    expect(out).toContain("def foo_bar_url_2(");
  });
});
