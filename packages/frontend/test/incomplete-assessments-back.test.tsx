// @vitest-environment happy-dom
// spec/slopbot/assessmentInbox.md, "A continuation cursor visits each remaining pull request exactly once"
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IncompleteAssessments } from "../src/screens/admin/IncompleteAssessments.tsx";
import { clearanceStateLabel } from "../src/screens/admin/vetting.ts";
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

describe("clearance state labels (spec/security/enforcement.md, \"Each repository clears on its own admission, exemption or retained clean scan\") (run275)", () => {
  it("an unknown state named like an Object.prototype member reads as itself", () => {
    expect(clearanceStateLabel("toString")).toBe("toString");
    expect(clearanceStateLabel("constructor")).toBe("constructor");
    expect(clearanceStateLabel("cleared")).toBe("Cleared");
    expect(clearanceStateLabel("mystery")).toBe("mystery");
  });
});
