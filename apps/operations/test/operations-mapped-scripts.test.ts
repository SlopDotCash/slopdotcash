import { describe, expect, it } from "vitest";
import { mappedScripts } from "../src/release/publish/config.vibe";

const entry = (name: string, template: boolean, pages = false) =>
  ({ template, file: { name, ...(pages ? { pages_build_output_dir: "./dist" } : {}) } }) as never;

describe("mappedScripts", () => {
  it("maps deployable Workers only, never templates or Pages", () => {
    const mapped = mappedScripts([
      entry("project-payment-keeper", true),
      entry("slop-notify", false),
      entry("slop-notify-staging", false),
      entry("slop-cash", false, true),
    ]);
    expect([...mapped].sort()).toEqual(["slop-notify", "slop-notify-staging"]);
  });
});
