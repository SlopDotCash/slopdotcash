// spec/settlement/keeperLifecycle.md, "Public and wrong internal routes cannot start work"
import { describe, expect, it } from "vitest";
import { tickObject } from "../src/workers/keeper.classes.ts";
const envOf = (response: Response) => ({ KEEPER: { idFromName: () => "id", get: () => ({ fetch: async () => response }) } }) as never;
describe("keeper tick body", () => {
  it("a tick answer with no readable body is not ok", async () => {
    expect(await tickObject(envOf(new Response("not json", { status: 200 })), "keeper")).toEqual({ ok: false, body: undefined });
  });
  it("a tick answer with a body still reads ok", async () => {
    expect(await tickObject(envOf(Response.json({ done: true })), "keeper")).toEqual({ ok: true, body: { done: true } });
  });
});
