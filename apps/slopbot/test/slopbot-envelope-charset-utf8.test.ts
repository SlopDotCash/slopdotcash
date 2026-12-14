// spec/slopbot/historicalImport.md, "The import needs an administrator, a deployed producer and registered accepted work before the API start"
import { describe, expect, it } from "vitest";
import { historicalParts } from "../src/import/parts.ts";

async function parts(charset: string) {
  const form = new FormData();
  form.append("envelope", new File(['{"a":1}'], "envelope.json", { type: `application/json; charset=${charset}` }));
  form.append("bundle", new File(["bundle-bytes"], "bundle.bin"));
  const request = new Response(form);
  const bytes = new Uint8Array(await request.arrayBuffer());
  return historicalParts(bytes, request.headers.get("content-type") ?? "");
}

describe("slopbot historical import envelope", () => {
  it("an envelope labelled charset=utf8 is a UTF-8 envelope", async () => {
    expect((await parts("utf8"))?.envelope).toBe('{"a":1}');
    expect((await parts("UTF-8"))?.envelope).toBe('{"a":1}');
    expect(await parts("iso-8859-1")).toBeUndefined();
  });
});
