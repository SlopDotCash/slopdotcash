// spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read"
import { Arbitrary } from "effect";
import { contract } from "vibestack/testing";
import { entryTypeOfMode } from "./gitObject.ts";

const modes = ["040000", "40000", "100644", "100755", "120000", "160000", "0040000", ""] as const;

export const aTreeModeCountsInEitherSpelling = contract({
  input: Arbitrary.Constant(modes),
  run: (all) => all.map((mode) => entryTypeOfMode(mode)),
  deterministic: true,
  invariant: (_all, outcomes) =>
    outcomes.join(",") === "tree,tree,blob,blob,blob,commit,,",
});
