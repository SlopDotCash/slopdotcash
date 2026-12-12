import { expect, it } from "vitest";
import { FaultArmory } from "../server.ts";

it("refuses a fault count or retry delay that is not a whole non-negative number", () => {
  const armory = new FaultArmory();
  expect(() => armory.arm({ path: "/x", status: 503, remaining: 1.5 })).toThrow(/remaining/);
  expect(() => armory.arm({ path: "/x", status: 429, retryAfter: -2.5 })).toThrow(/retryAfter/);
  expect(armory.list()).toEqual([]);
  const armed = armory.arm({ path: "/x", status: 429, remaining: 1, retryAfter: 3 });
  expect(armed.remaining).toBe(1);
  expect(armed.retryAfter).toBe(3);
});

it("drops fault headers that cannot be written on the wire", () => {
  const armory = new FaultArmory();
  const armed = armory.arm({
    path: "/x",
    status: 503,
    headers: { "x-ok": "yes", "x-a": "b\r\nInjected: y", "bad name": "v" },
  });
  expect(armed.headers).toEqual({ "x-ok": "yes" });
});
