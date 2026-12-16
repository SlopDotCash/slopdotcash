import { describe, expect, it } from "vitest";
import { defaultCaptureFile } from "../cli.ts";

describe("defaultCaptureFile", () => {
  it("keeps captures that differ only by query in different files", () => {
    expect(defaultCaptureFile("api", "GET", "https://x.test/items?page=1")).not.toBe(
      defaultCaptureFile("api", "GET", "https://x.test/items?page=2"),
    );
    expect(defaultCaptureFile("api", "GET", "https://x.test/items")).toBe("emulators/captures/api/get-items.json");
    expect(defaultCaptureFile("api", "../../evil", "https://x.test/items")).toBe("emulators/captures/api/evil-items.json");
  });
});
