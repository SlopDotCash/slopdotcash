// @vitest-environment happy-dom
// spec/slopbot/assessmentInbox.md, "A continuation cursor visits each remaining pull request exactly once"
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IncompleteAssessments, untilRetry } from "../src/screens/admin/IncompleteAssessments.tsx";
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

describe("incomplete assessment retry label (run277)", () => {
  it("an unreadable retry time reads unknown, not NaN days, and a day reads as a day", () => {
    expect(untilRetry("not-a-date", 0)).toBe("unknown");
    expect(untilRetry(new Date(1439 * 60_000).toISOString(), 0)).toBe("in 1d");
    expect(untilRetry(new Date(90 * 60_000).toISOString(), 0)).toBe("in 2h");
    expect(untilRetry(new Date(30 * 60_000).toISOString(), 0)).toBe("in 30m");
    expect(untilRetry(new Date(0).toISOString(), 0)).toBe("due");
  });
});
