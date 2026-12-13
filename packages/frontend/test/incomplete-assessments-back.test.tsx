// @vitest-environment happy-dom
// spec/slopbot/assessmentInbox.md, "A continuation cursor visits each remaining pull request exactly once"
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { scanClearanceView } from "../src/projections/clearance.ts";
import { IncompleteAssessments } from "../src/screens/admin/IncompleteAssessments.tsx";
import { queue, queueReadAt } from "../src/screens/inbox/fixtures.ts";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
environment.IS_REACT_ACT_ENVIRONMENT = true;

describe("incomplete assessments paging", () => {
  let root: Root | undefined;
  let container: HTMLDivElement | undefined;

  const render = async (props: Partial<Parameters<typeof IncompleteAssessments>[0]>) => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    const full = {
      queue,
      now: queueReadAt,
      onEarlier: vi.fn(),
      onMore: vi.fn(),
      onRetry: vi.fn(),
      ...props,
    };
    await act(() => Promise.resolve().then(() => root?.render(<IncompleteAssessments {...full} />)));
    return { el: container, props: full };
  };

  afterEach(async () => {
    await act(() => Promise.resolve().then(() => root?.unmount()));
    container?.remove();
    root = undefined;
    container = undefined;
  });

  it("keeps Back beside Retry when a later page fails to load (spec/slopbot/assessmentInbox.md, \"A continuation cursor visits each remaining pull request exactly once\")", async () => {
    const { el, props } = await render({ queue: undefined, failed: true, hasEarlier: true });
    expect(el.textContent).toContain("The assessment queue could not load.");
    const buttons = [...el.querySelectorAll("button")];
    expect(buttons.map((button) => button.textContent)).toEqual(["Retry", "Back"]);
    await act(() => Promise.resolve().then(() => buttons[1]?.click()));
    expect(props.onEarlier).toHaveBeenCalledTimes(1);
  });

  it("shows no Back when the first page fails to load (spec/slopbot/assessmentInbox.md, \"A continuation cursor visits each remaining pull request exactly once\")", async () => {
    const { el } = await render({ queue: undefined, failed: true });
    expect([...el.querySelectorAll("button")].map((button) => button.textContent)).toEqual(["Retry"]);
  });
});

describe("scan clearance badges (spec/security/enforcement.md, \"Clearance and restrictions are separate dimensions with their own records\") (run274)", () => {
  it("a category with no open findings is not a danger badge", () => {
    const view = scanClearanceView({
      state: "incomplete",
      heldArtifacts: 0,
      scan: {
        flaggedChecks: [],
        checksNotRun: [],
        incompleteSurfaces: [],
        visibilityGaps: [],
        openFindings: [{ category: "secrets", count: 0 }],
        review: { primary: { status: "completed", verdict: "no-findings", risk: "low" }, specialist: null, escalated: false },
      },
    });
    expect(view?.checks).toEqual([{ tone: "success", icon: "pass", label: "No check flagged" }]);
  });
});
