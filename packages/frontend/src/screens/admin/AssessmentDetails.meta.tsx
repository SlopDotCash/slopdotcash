import { expect, screen } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { AssessmentDetailsProps } from "./AssessmentDetails.tsx";
import { assessment } from "./fixtures.ts";

export const meta: ComponentMeta<AssessmentDetailsProps> = {
  args: { assessment },
  examples: { Stopped: { assessment: { ...assessment, outcome: { kind: "stop", reasons: [{ code: "suspected-malice", text: "A reviewer suspects deliberate harm." }] } } }, Unreadable: { assessment: { ...assessment, result: { findings: "none" } } } },
  play: {
    // spec/security/admission.md, "The outcome and the per-assessment record are what enforcement reads"
    Default: async () => {
      await expect(screen.getByText("Incomplete")).toBeTruthy();
      await expect(screen.getByRole("link", { name: /Evidence/ }).getAttribute("href")).toBe("/vetting-evidence?assessmentId=assess-1&runId=run-1");
      await expect(screen.getByText("Credential Theft")).toBeTruthy();
      await expect(screen.getByText("Needs your decision")).toBeTruthy();
      await expect(screen.getByText("It holds a program or outside code the scan could not read.")).toBeTruthy();
      await expect(screen.getByText("Primary reviewer: any signed-in account can delete another account's server.")).toBeTruthy();
    },
    // spec/security/admission.md, "A finished scan stops, waits for the operator or passes"
    Stopped: async () => {
      await expect(screen.getByText("Stop")).toBeTruthy();
      await expect(screen.getByText("A reviewer suspects deliberate harm.")).toBeTruthy();
    },
    // spec/security/admission.md, "The outcome and the per-assessment record are what enforcement reads"
    Unreadable: async () => {
      await expect(screen.getByText("The recorded result could not be read.")).toBeTruthy();
      await expect(screen.queryByRole("link", { name: /Evidence/ })).toBeNull();
    },
  },
};
