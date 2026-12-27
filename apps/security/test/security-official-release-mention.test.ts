import { assert, describe, it } from "@effect/vitest";
import { mentionedRepositories } from "../src/scanner/official/releases.ts";

const utf8 = (text: string) => new TextEncoder().encode(text);
const wanted = [{ name: "libplayer.so", sha256: "0".repeat(64), bytes: 12 }];

describe('Official release mentions (spec/security/admission.md, "A compiled file identical to an official release is not an unread file")', () => {
  it("a project mentioned by its SSH clone address is searched, like one mentioned by its web address", () => {
    const files = [
      { path: ".gitmodules", bytes: utf8("[submodule \"player\"]\n\turl = git@github.com:upstream/player.git\n") },
      { path: "README.md", bytes: utf8("libplayer comes from git@ssh.github.com:upstream/player.git\n") },
    ];
    assert.deepStrictEqual(mentionedRepositories(files, wanted), ["upstream/player"]);
  });

  it("a web mention still resolves and a port is not read as an owner", () => {
    const files = [{ path: "README.md", bytes: utf8("See https://github.com/upstream/player for libplayer, mirrored at https://github.com:443/upstream/player\n") }];
    assert.deepStrictEqual(mentionedRepositories(files, wanted), ["upstream/player"]);
  });
});
