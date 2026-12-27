// spec/slopbot/cardGate.md, "Waive and trust work only for someone with write access"; spec/slopbot/appeals.md, "Only the author opens an appeal of a recorded finding, once per revision"; spec/slopbot/closure.md, "The evidence finding names a field that the declared change types of a signed Slop submission require"
import { describe, expect, it } from "vitest";
import { appealCommandIn, decisionCommandIn, disputeCommandIn, trustLoginIn, waiveCommandIn } from "../src/ingress/commands.ts";

const fenced = (command: string) => ["For example:", "", "```", command, "```"].join("\n");
const commented = (command: string) => ["<!--", command, "-->"].join("\n");

describe("slopbot commands count only where a reader sees them as text", () => {
  it("ignores a waive or trust command inside a code fence or HTML comment", () => {
    expect(waiveCommandIn(fenced("/slopbot waive"))).toBe(false);
    expect(waiveCommandIn(commented("/slopbot waive"))).toBe(false);
    expect(trustLoginIn(fenced("/slopbot trust @nina"))).toBeUndefined();
    expect(trustLoginIn(commented("/slopbot trust @nina"))).toBeUndefined();
  });

  it("ignores an appeal, dispute or decision command inside a code fence or HTML comment", () => {
    expect(appealCommandIn(fenced("/slopbot appeal: this is wrong"))).toBe(false);
    expect(disputeCommandIn(commented("/slopbot dispute: this is wrong"))).toBe(false);
    expect(decisionCommandIn(fenced("/slopbot accept"))).toBeUndefined();
    expect(decisionCommandIn(commented("/slopbot uphold"))).toBeUndefined();
  });

  it("ignores a command in an indented code block", () => {
    expect(waiveCommandIn("Example:\n\n    /slopbot waive")).toBe(false);
    expect(appealCommandIn("Example:\n\n\t/slopbot appeal")).toBe(false);
  });

  it("still reads a visible command, with its trust login or decision target", () => {
    expect(waiveCommandIn("Good try.\n/slopbot waive")).toBe(true);
    expect(waiveCommandIn("```\n/slopbot waive\n```\n\n/slopbot waive")).toBe(true);
    expect(trustLoginIn("/slopbot trust @nina")).toBe("nina");
    expect(appealCommandIn("/slopbot appeal: this is wrong")).toBe(true);
    expect(disputeCommandIn("/slopbot dispute")).toBe(true);
    expect(decisionCommandIn("/slopbot accept appeal:abc")).toEqual({ command: "accept", target: "appeal:abc" });
  });
});
