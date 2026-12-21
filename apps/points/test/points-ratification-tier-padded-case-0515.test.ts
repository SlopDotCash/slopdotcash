//@ backend dafny
import { describe, expect, it } from "vitest";
import { isMaintainerAssociation, tierThirds } from "../src/kernels/scoring/ratification.ts";

describe("ratification tier recording spelling", () => {
  it("reads a padded or differently-cased tier and association the same as ordinary ones", () => {
    expect(tierThirds(" Large ")).toBe(24);
    expect(tierThirds("XL")).toBe(45);
    expect(tierThirds("large")).toBe(24);
    expect(isMaintainerAssociation(" owner ")).toBe(true);
    expect(isMaintainerAssociation("Collaborator")).toBe(true);
  });

  it("still reads an unrecognized tier as zero and a non-maintainer as no maintainer", () => {
    expect(tierThirds("huge")).toBe(0);
    expect(isMaintainerAssociation("CONTRIBUTOR")).toBe(false);
    expect(isMaintainerAssociation("NONE")).toBe(false);
  });
});
