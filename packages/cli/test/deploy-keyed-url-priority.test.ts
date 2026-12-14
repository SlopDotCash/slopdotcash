import { describe, expect, it } from "vitest";
import { extractDeployedUrl } from "../src/commands/deploy.ts";

describe("extractDeployedUrl priority", () => {
  it("prefers the keyed deployed URL over a later bare root URL", () => {
    const output = [
      'url: "https://app.example.com/preview/abc"',
      "docs at https://alchemy.example.com",
    ].join("\n");
    expect(extractDeployedUrl(output)).toBe("https://app.example.com");
    expect(extractDeployedUrl("see https://app.example.com")).toBe("https://app.example.com");
  });
});
