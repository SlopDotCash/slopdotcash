// @vitest-environment happy-dom
// spec/slopbot/assessmentInbox.md, "Only a matching accepted final outcome at or after the gap resolves it"
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IncompleteAssessments } from "../src/screens/admin/IncompleteAssessments.tsx";
import { queue, queueReadAt } from "../src/screens/inbox/fixtures.ts";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
environment.IS_REACT_ACT_ENVIRONMENT = true;

describe("incomplete assessments retry date", () => {
  let root: Root | undefined;
  let container: HTMLDivElement | undefined;

  afterEach(async () => {
    await act(() => Promise.resolve().then(() => root?.unmount()));
    container?.remove();
    root = undefined;
    container = undefined;
  });

  it("an unreadable retry date reads as a dash instead of NaN days", async () => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    const unreadable = {
      ...queue,
      items: queue.items.map((item, index) => (index === 0 ? { ...item, retryAt: "not-a-date" } : item)),
    };
    await act(() =>
      Promise.resolve().then(() =>
        root?.render(
          <IncompleteAssessments queue={unreadable} now={queueReadAt} onEarlier={vi.fn()} onMore={vi.fn()} onRetry={vi.fn()} />,
        ),
      ),
    );
    expect(container.textContent).not.toContain("NaN");
    expect(container.querySelector("time")?.textContent).toBe("—");
  });
});
