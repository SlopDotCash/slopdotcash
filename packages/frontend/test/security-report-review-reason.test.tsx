// @vitest-environment happy-dom
// spec/security/screening.md, "A late result cannot replace human review or a newly saved version"; spec/frontend/reportDetails.md, "Private report IDs scope both heading references"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { headings, reportText, submissions } from "../src/screens/security/program/fixtures.ts";
import { ReportDetail } from "../src/screens/security/program/ReportDetail.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("security report review reason", () => {
  it("keeps the reason when the review is sent and bounds it at the accepted length", async () => {
    const sent: Array<readonly [string, string]> = [];
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    try {
      await act(() =>
        Promise.resolve(
          root.render(
            <ReportDetail
              submission={submissions.reviewing}
              headings={headings}
              open
              onOpenChange={() => {}}
              detail={{ status: "ready", report: reportText }}
              onRetry={() => {}}
              busy={false}
              onRevise={() => {}}
              onReview={(decision, reason) => sent.push([decision, reason])}
            />,
          ),
        ),
      );
      const field = host.querySelector<HTMLTextAreaElement>("textarea");
      expect(field).not.toBeNull();
      expect(field?.maxLength).toBe(2000);
      await act(() => {
        if (field) {
          Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(field, "Reproduced on a fork.");
          field.dispatchEvent(new Event("input", { bubbles: true }));
          field.dispatchEvent(new Event("change", { bubbles: true }));
        }
        return Promise.resolve();
      });
      const button = [...host.querySelectorAll("button")].find((entry) => entry.textContent?.includes("Forward to owner"));
      await act(() => { button?.click(); return Promise.resolve(); });
      expect(sent).toEqual([["forward", "Reproduced on a fork."]]);
      expect(field?.value).toBe("Reproduced on a fork.");
      const landed = { ...submissions.reviewing, intake: { ...submissions.reviewing.intake, reviewedAt: "2026-11-16T15:00:00.000Z" } };
      await act(() =>
        Promise.resolve(
          root.render(
            <ReportDetail submission={landed} headings={headings} open onOpenChange={() => {}} detail={{ status: "ready", report: reportText }} onRetry={() => {}} busy={false} onRevise={() => {}} onReview={(decision, reason) => sent.push([decision, reason])} />,
          ),
        ),
      );
      expect(host.querySelector<HTMLTextAreaElement>("textarea")?.value).toBe("");
    } finally {
      await act(() => Promise.resolve(root.unmount()));
      host.remove();
    }
  });
});
