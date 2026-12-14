// spec/ui/status.md, "Story: Read a state without relying on color"
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Stepper } from "../src/components/Stepper.tsx";

const steps = ["Project", "Rewards", "Review"];

describe("Stepper current step", () => {
  it("marks the steps before the current one done and the current one as the step", () => {
    const html = renderToString(<Stepper steps={steps} current={1} />);
    expect(html).toContain('aria-label="Done"');
    expect(html.match(/aria-current="step"/gu)).toHaveLength(1);
  });

  it("reads a fractional or out-of-range current as the nearest step in range", () => {
    const fractional = renderToString(<Stepper steps={steps} current={1.5} />);
    expect(fractional.match(/aria-current="step"/gu)).toHaveLength(1);
    const past = renderToString(<Stepper steps={steps} current={99} />);
    expect(past.match(/aria-label="Done"/gu)).toHaveLength(3);
    const before = renderToString(<Stepper steps={steps} current={-2} />);
    expect(before.match(/aria-current="step"/gu)).toHaveLength(1);
    expect(before).not.toContain('aria-label="Done"');
  });

  it("shows no current step for a non-finite current", () => {
    const html = renderToString(<Stepper steps={steps} current={Number.NaN} />);
    expect(html).not.toContain('aria-current="step"');
    expect(html).not.toContain('aria-label="Done"');
  });
});
