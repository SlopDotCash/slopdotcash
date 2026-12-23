// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { withOwnerLinks } from "../src/kernels/projectLinks.ts";
describe("owner links recording spelling", () => {
  it("replaces padded old links the same as ordinary ones", () => {
    expect(withOwnerLinks(
      { " Website ": " https://old.example ", X: "https://x.com/old", " Docs ": " https://docs.example " },
      " https://new.example ",
      " https://x.com/new ",
    )).toEqual({ docs: "https://docs.example", website: "https://new.example", x: "https://x.com/new" });
    expect(withOwnerLinks({ website: "https://old.example", x: "https://x.com/old" }, "   ", " ")).toEqual({});
  });
  it("still replaces ordinary links as before", () => {
    expect(withOwnerLinks(
      { website: "https://old.example", x: "https://x.com/old", docs: "https://docs.example" },
      "https://new.example",
      "https://x.com/new",
    )).toEqual({ docs: "https://docs.example", website: "https://new.example", x: "https://x.com/new" });
    expect(withOwnerLinks({ docs: "https://docs.example" }, null, null)).toEqual({ docs: "https://docs.example" });
  });
});
