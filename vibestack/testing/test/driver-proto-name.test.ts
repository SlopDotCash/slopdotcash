import { describe, expect, it } from "vitest";
import { parseDrivers } from "../../config.ts";

describe("parseDrivers", () => {
  it("a driver named __proto__ is kept as a driver", () => {
    const drivers = parseDrivers(JSON.parse('{"__proto__":{"command":"run it"},"web":"serve"}'), "drivers", "test");
    expect(Object.keys(drivers).sort()).toEqual(["__proto__", "web"]);
    expect(drivers["__proto__"]).toEqual({ command: "run it" });
    expect(drivers.web).toBe("serve");
  });
});
