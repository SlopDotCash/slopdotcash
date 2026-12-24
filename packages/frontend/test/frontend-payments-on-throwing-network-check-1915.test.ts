import { describe, expect, it } from "vitest";
import { paymentsOn } from "../src/screens/public/funding.ts";

const project = (networks: string[]) =>
  ({ reward: { kind: "monthly-pool" }, escrow: { deployments: networks.map((network) => ({ network })) } }) as never;

describe("paymentsOn with a failing network check", () => {
  it("treats a throwing network check as not paying instead of throwing", () => {
    expect(paymentsOn(project(["base"]), () => { throw new Error("read failed"); })).toBe(false);
    const check = (network: string) => {
      if (network === "bad") throw new Error("read failed");
      return network === "base";
    };
    expect(paymentsOn(project(["bad", "base"]), check)).toBe(true);
  });

  it("still reports an ordinary paying deployment", () => {
    expect(paymentsOn(project(["base"]), (network) => network === "base")).toBe(true);
    expect(paymentsOn(project(["base"]), () => false)).toBe(false);
  });
});
