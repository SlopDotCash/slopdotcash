// @vitest-environment happy-dom
// spec/backend/sponsorProgrammes.md, "Story: Set up and fund a sponsor programme under recorded rules"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { SponsorControlsPanel } from "../src/screens/public/SponsorProgrammeControls.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const runtime = {
  runFork: () => ({ addObserver: () => {}, interruptUnsafe: () => {} }),
  runPromiseExit: () => new Promise(() => {}),
} as never;
const detail = {
  programme: {
    id: "prog_1",
    projectId: "parser",
    sponsorGithubId: "7",
    asset: "USDC",
    startMonth: "2026-12",
    availableMinor: "1000000",
    outOfRotation: true,
  },
  intents: [],
} as never;

it("locks the sponsor deposit and intent fields while a send is in flight", async () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(<SponsorControlsPanel runtime={runtime} detail={detail} onUpdated={() => {}} statusNotice="" onNotice={() => {}} />);
  });
  const fields = [...host.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select")];
  expect(fields.length).toBeGreaterThan(5);
  expect(fields.every((field) => !field.disabled)).toBe(true);
  const amount = fields[0] as HTMLInputElement;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(amount, "10");
    amount.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const submit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("Record deposit"));
  await act(async () => {
    submit?.click();
    await Promise.resolve();
  });
  expect(fields.slice(0, 4).every((field) => field.disabled)).toBe(true);
  act(() => {
    root.unmount();
  });
  host.remove();
});
