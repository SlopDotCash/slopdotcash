// spec/security/admission.md, "A compiled file identical to an official release is not an unread file"
import { describe, expect, it } from "vitest";
import { mentionedRepositories } from "../src/scanner/official/releases.ts";

const utf8 = (text: string) => new TextEncoder().encode(text);
const wanted = [{ name: "libplayer.so", sha256: "0".repeat(64), bytes: 1 }];

describe("mentionedRepositories", () => {
  it("reads an upstream mention whatever case the github.com host is spelled in", () => {
    for (const host of ["github.com", "GitHub.com", "GITHUB.COM"]) {
      const files = [{ path: "README.md", bytes: utf8(`Uses https://${host}/upstream/player for libplayer.\n`) }];
      expect(mentionedRepositories(files, wanted)).toEqual(["upstream/player"]);
    }
  });
});
