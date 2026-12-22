import { describe, expect, it } from "vitest";
import { splice } from "../../prove.ts";

const gen = "lemma foo_ensures()\n{\n}\n";

describe("splice", () => {
  it("adds the Std module when a proof file spaces the dots in a Std name", () => {
    const proof = {
      file: "spec/foo.proof.dfy",
      text: "lemma Helper(xs: seq<int>)\n  ensures Std . Collections . Seq . All(xs, x => x == x)\n{\n}\n",
    };
    expect(splice(gen, { proof, axioms: [] }).dfy).toContain("module Std.Collections.Seq {");
  });

  it("does not add the Std module for a Std name only mentioned in a comment", () => {
    const proof = {
      file: "spec/foo.proof.dfy",
      text: "// Std.Collections.Seq.All would say this\nlemma Helper()\n  ensures true\n{\n}\n",
    };
    expect(splice(gen, { proof, axioms: [] }).dfy).not.toContain("module Std.Collections.Seq {");
  });
});
