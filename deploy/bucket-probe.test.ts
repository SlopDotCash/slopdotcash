import { describe, expect, it } from "vitest";

// The probe is a plain .mjs worker script with no type declarations.
const probe = (await import("./bucket-probe.mjs" as string)).default as {
  fetch: (request: Request, env: unknown) => Promise<Response>;
};

function fakeDb() {
  const batches: unknown[][] = [];
  return {
    batches,
    prepare: (sql: string) => ({ sql, bind: (...params: unknown[]) => ({ sql, params }) }),
    batch: async (statements: unknown[]) => {
      batches.push(statements);
    },
  };
}

const post = (body: string) =>
  new Request("http://probe/sql", { method: "POST", body });

describe("bucket probe /sql", () => {
  it("refuses a malformed statements body instead of crashing or reporting zero executed", async () => {
    for (const body of [
      "{bad json",
      JSON.stringify({}),
      JSON.stringify({ statements: "select 1" }),
      JSON.stringify({ statements: [null] }),
      JSON.stringify({ statements: [{ sql: 1 }] }),
      JSON.stringify({ statements: [{ sql: "select ?", params: "x" }] }),
    ]) {
      const db = fakeDb();
      const response = await probe.fetch(post(body), { SLOP_DB: db });
      expect(response.status).toBe(400);
      expect(db.batches).toEqual([]);
    }
  });

  it("still executes string and parameterized statements", async () => {
    const db = fakeDb();
    const response = await probe.fetch(
      post(JSON.stringify({ statements: ["select 1", { sql: "select ?", params: [2] }] })),
      { SLOP_DB: db },
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ executed: 2 });
    expect(db.batches).toHaveLength(1);
  });
});
