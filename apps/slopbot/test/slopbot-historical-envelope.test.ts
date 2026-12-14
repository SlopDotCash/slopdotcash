// spec/slopbot/historicalImport.md, "The import needs an administrator, a deployed producer and registered accepted work before the API start"
import { describe, expect, it } from "vitest";
import { historicalParts } from "../src/import/parts.ts";

async function parts(envelope: string) {
  const form = new FormData();
  form.set("envelope", new File([envelope], "envelope.json", { type: "application/json" }));
  form.set("bundle", new File(["bundle"], "bundle.bin"));
  const response = new Response(form);
  return historicalParts(new Uint8Array(await response.arrayBuffer()), response.headers.get("content-type") ?? "");
}

describe("historical import parts", () => {
  it("refuses an empty envelope like an empty bundle", async () => {
    await expect(parts("")).resolves.toBeUndefined();
    await expect(parts("{}")).resolves.toEqual({ envelope: "{}", bundle: new TextEncoder().encode("bundle") });
  });
});
