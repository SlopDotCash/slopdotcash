import { describe, expect, it } from "vitest";
import { instanceValue } from "../../gen/kinds.ts";

const reflected = { spec: "shop", steps: ["buy", "pay"], senders: ["Shopper"], admits: [["buy", "Shopper"]] };

describe("instanceValue", () => {
  it("trims the reflected machine itself to its name, wherever the instance holds it", () => {
    expect(instanceValue({ name: "main", machine: reflected }, {}, reflected)).toEqual({
      name: "main",
      machine: { spec: "shop" },
    });
  });

  it("keeps a record of the instance's own that is merely shaped like a machine", () => {
    const audit = { spec: "audit", steps: ["buy"], senders: ["Shopper"], admits: [] };
    expect(instanceValue({ name: "main", audit }, {}, reflected)).toEqual({ name: "main", audit });
    expect(instanceValue({ name: "main", audit }, {})).toEqual({ name: "main", audit });
  });

  it("keeps the instance's fields and merges the derived ones as before", () => {
    expect(instanceValue({ name: "main", routes: [{ path: "/" }] }, { label: "Main" }, reflected)).toEqual({
      name: "main",
      routes: [{ path: "/" }],
      label: "Main",
    });
  });
});
