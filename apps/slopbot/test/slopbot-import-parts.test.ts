// spec/slopbot/historicalImport.md, "The import needs an administrator, a deployed producer and registered accepted work before the API start"
import { describe, expect, it } from "vitest";
import { historicalParts } from "../src/import/parts.ts";
import { unitsText } from "../src/fee/comments.ts";

describe("historicalParts", () => {
  it("returns undefined instead of throwing when contentType contains invalid header characters", async () => {
    const empty = new Uint8Array(new ArrayBuffer(0));
    await expect(historicalParts(empty, "multipart/form-data;\r\nX-Injected: 1")).resolves.toBeUndefined();
    await expect(historicalParts(empty, "multipart/form-data; boundary=abc\u0000")).resolves.toBeUndefined();
    await expect(historicalParts(empty, "multipart/form-data; boundary=\u2603")).resolves.toBeUndefined();
  });

  it("extracts valid multipart envelope and bundle parts", async () => {
    const boundary = "----slop-test-boundary";
    const payload = [
      `--${boundary}`,
      'Content-Disposition: form-data; name="envelope"; filename="envelope.json"',
      "Content-Type: application/json",
      "",
      '{"ok":true}',
      `--${boundary}`,
      'Content-Disposition: form-data; name="bundle"; filename="bundle.bin"',
      "Content-Type: application/octet-stream",
      "",
      "bundle-bytes",
      `--${boundary}--`,
      "",
    ].join("\r\n");
    const encoded = new TextEncoder().encode(payload);
    const bytes = new Uint8Array(new ArrayBuffer(encoded.byteLength));
    bytes.set(encoded);
    const result = await historicalParts(bytes, `multipart/form-data; boundary=${boundary}`);
    expect(result).toBeDefined();
    expect(result?.envelope).toBe('{"ok":true}');
    expect(new TextDecoder().decode(result?.bundle)).toBe("bundle-bytes");
  });
});

describe("unitsText", () => {
  it("formats negative base units with one leading sign instead of a signed fraction", () => {
    expect(unitsText("-1", 6)).toBe("-0.000001");
    expect(unitsText("-1500000", 6)).toBe("-1.5");
    expect(unitsText("-1000000", 6)).toBe("-1");
    expect(unitsText("1500000", 6)).toBe("1.5");
    expect(unitsText("0", 6)).toBe("0");
  });
});
