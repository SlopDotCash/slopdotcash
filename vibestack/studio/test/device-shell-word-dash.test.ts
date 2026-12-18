import { describe, expect, it } from "vitest";
import { shellWord } from "../src/device.ts";

describe("shellWord", () => {
  it("quotes a word a shell would read as a flag", () => {
    expect(shellWord("-foo")).toBe("'-foo'");
    expect(shellWord("--app")).toBe("'--app'");
  });
  it("leaves a plain path word bare", () => {
    expect(shellWord("apps/web")).toBe("apps/web");
  });
});
