import { describe, expect, it } from "vitest";
import { pythonKindsModule } from "../../gen/python.ts";
const ep = (name: string, path: string) => ({ name, typeName: "Endpoint", value: { method: "GET", path, auth: "none", response: "ok" } });
describe("pythonKindsModule endpoint constants", () => {
  it("keeps endpoints whose names normalise to one constant", () => {
    const out = pythonKindsModule({ source: "spec/till.md", name: "till" } as any, [
      ep("getUser", "/user"), ep("get_user", "/user-legacy"), ep("endpoints", "/all"),
    ] as any);
    expect(out).toContain("GET_USER: Final[EndpointSpec]");
    expect(out).toContain("GET_USER_2: Final[EndpointSpec]");
    expect(out).toContain("ENDPOINTS_2: Final[EndpointSpec]");
    expect(out).toContain("= (GET_USER, GET_USER_2, ENDPOINTS_2)");
  });
});
