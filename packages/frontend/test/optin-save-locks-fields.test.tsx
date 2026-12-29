// @vitest-environment happy-dom
// spec/backend/recruitingOptIn.md, "Story: Manage recruiting opt-in on account settings"; spec/backend/checkerOptIn.md, "Story: Opt in to take paid checks"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { OptInForm } from "../src/screens/account/PaidChecksOptIn.tsx";
import { RecruitingForm } from "../src/screens/account/RecruitingOptIn.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("opt-in forms while a save is in flight", () => {
  it("locks the recruiting fields and the paid-check kinds until the save lands", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    try {
      await act(() =>
        Promise.resolve(
          root.render(
            <>
              <RecruitingForm
                state={{ optedIn: true, disclosure: "Employers can reach you.", languages: ["TypeScript"], projects: ["slop"], note: "Open", updatedAt: "2026-12-01T00:00:00.000Z" }}
                busy
                error=""
                notice=""
                onSave={() => {}}
              />
              <OptInForm state={{ optedIn: true, kinds: ["ManualQa"], updatedAt: "2026-12-01T00:00:00.000Z" }} busy error="" notice="" onSave={() => {}} />
            </>,
          ),
        ),
      );
      const inputs = [...host.querySelectorAll("input")];
      expect(inputs.length).toBeGreaterThan(0);
      expect(inputs.every((input) => input.disabled)).toBe(true);
      const boxes = [...host.querySelectorAll<HTMLButtonElement>('button[role="checkbox"]')];
      expect(boxes.length).toBeGreaterThan(0);
      expect(boxes.every((box) => box.disabled)).toBe(true);
    } finally {
      act(() => root.unmount());
      host.remove();
    }
  });
});
