import { describe, expect, it } from "vitest";
import { ownerAvatar } from "../src/screens/setup/fields/ProjectImageField.tsx";

describe("ownerAvatar", () => {
  it('trims a padded owner login and names no avatar for a blank one (spec/frontend/presentation.md, "Setup presents Project, Rewards and Review with both skill previews")', () => {
    expect(ownerAvatar(" octocat ")).toBe("https://avatars.githubusercontent.com/octocat?size=128");
    expect(ownerAvatar("  ")).toBe("");
    expect(ownerAvatar("")).toBe("");
    expect(ownerAvatar("octocat")).toBe("https://avatars.githubusercontent.com/octocat?size=128");
  });
});
