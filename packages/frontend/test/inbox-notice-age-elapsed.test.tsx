// @vitest-environment happy-dom
// spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { InboxItem } from "../src/screens/inbox/InboxItem.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function ageText(sourceAt: string, readAt: string): string {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(
      <ol>
        <InboxItem
          notice={{
            eventKey: "project-revision:age",
            kind: "project_revision",
            subject: "slop",
            detail: null,
            actionPath: "/inbox",
            sourceAt,
            createdAt: sourceAt,
            readAt: null,
          }}
          readAtMs={Date.parse(readAt)}
          opened={false}
          onToggle={() => undefined}
          onOpen={() => undefined}
          onFollow={() => undefined}
          onAcknowledge={() => undefined}
        />
      </ol>,
    );
  });
  const text = host.querySelector("time")?.textContent ?? "";
  act(() => root.unmount());
  host.remove();
  return text;
}

describe("inbox notice age", () => {
  it("counts whole elapsed minutes, not crossed minute boundaries (spec/frontend/presentation.md, \"A row's age reads as now, minutes or hours for a day and then as its date\")", () => {
    expect(ageText("2026-12-06T10:00:59.000Z", "2026-12-06T10:01:01.000Z")).toBe("now");
    expect(ageText("2026-12-06T09:00:59.000Z", "2026-12-06T10:00:01.000Z")).toBe("59m");
    expect(ageText("2026-12-05T10:00:59.000Z", "2026-12-06T10:00:01.000Z")).toBe("23h");
    expect(ageText("2026-12-06T10:01:00.000Z", "2026-12-06T10:00:00.000Z")).toBe("now");
  });
});
