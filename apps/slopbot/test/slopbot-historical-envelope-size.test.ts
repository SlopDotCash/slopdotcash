// spec/slopbot/historicalImport.md, "The import needs an administrator, a deployed producer and registered accepted work before the API start"
import { describe, expect, it } from "vitest";
import { historicalParts } from "../src/import/parts.ts";

async function partsOf(envelope: string) {
  const form = new FormData();
  form.set("envelope", new File([envelope], "envelope.json", { type: "application/json" }));
  form.set("bundle", new File(["x"], "bundle.bin"));
  const request = new Request("http://localhost/", { method: "POST", body: form });
  return historicalParts(new Uint8Array(await request.arrayBuffer()), request.headers.get("content-type") ?? "");
}

describe("historical import envelope", () => {
  it("refuses an empty or oversized envelope", async () => {
    expect(await partsOf("{}")).toBeDefined();
    expect(await partsOf("")).toBeUndefined();
    expect(await partsOf("x".repeat(1048577))).toBeUndefined();
  });
});
