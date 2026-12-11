// @vitest-environment happy-dom
// spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"; spec/frontend/ownerMonthly.md, "Only a current manager edits, and the editor closes at the cutoff"
import { scheduler } from "node:timers/promises";
import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { pageRuntime } from "../src/app/runtime.vibe";
import { proposedMonth } from "../src/screens/funding/awards/fixtures.ts";
import { OwnerAwards } from "../src/screens/funding/awards/OwnerAwards.tsx";
import { lockProject } from "../src/screens/funding/vault/fixtures.ts";
import { BrowserSession } from "../src/session/browserSession.vibe";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const project = { ...lockProject, id: "followed-month", slug: "followed-month" };
const reads: Array<{ readonly period: string; readonly answer: (response: Response) => void }> = [];

vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
  const { pathname } = new URL(new Request(input, init).url);
  const period = /\/projects\/followed-month\/monthly\/(\d{4}-\d{2})$/u.exec(pathname)?.[1];
  if (period !== undefined) return new Promise<Response>((answer) => reads.push({ period, answer }));
  return Promise.resolve(pathname === "/api/v1/project-session" ? Response.json({ session: { githubId: "7", githubLogin: "octocat", admin: false } }) : Response.json({ error: "not_found" }, { status: 404 }));
});

const failed = () => Response.json({ error: "monthly_unavailable", message: "The month could not be read." }, { status: 409 });
const month = (read: number, login: string) =>
  Response.json({ ...proposedMonth, projectId: project.id, period: reads[read]?.period, proposal: { ...proposedMonth.proposal, allocations: [{ githubUserId: "101", login, grossBase: "600000000", sourceDigest: "b".repeat(64), proposedGrossBase: "600000000" }] } });

async function openAwards() {
  const runtime = pageRuntime({ kind: "Project", projectId: project.id, cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" });
  await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const press = async (name: string) => {
    await act(() => Promise.resolve([...host.querySelectorAll("button")].find((button) => button.textContent?.trim() === name)?.click()));
  };
  await act(() => Promise.resolve(root.render(<OwnerAwards runtime={runtime} project={project} awardMonths={[]} networkPays={() => true} />)));
  const asked = reads.length + 1;
  await press("Open");
  await vi.waitFor(() => expect(reads).toHaveLength(asked));
  return {
    alert: () => host.querySelector('[role="alert"]')?.textContent ?? "",
    text: () => host.textContent ?? "",
    press,
    answer: async (read: number, response: Response) => {
      await act(() => Promise.resolve(reads[read]?.answer(response)));
    },
    leave: async () => {
      await act(() => Promise.resolve(root.unmount()));
      host.remove();
      await runtime.dispose();
    },
  };
}

it("reads a month again when the owner refreshes or returns after a failed read", async () => {
  let page = await openAwards();
  await page.answer(0, failed());
  await vi.waitFor(() => expect(page.alert()).toContain("could not be read"));
  await page.press("Refresh awards");
  await vi.waitFor(() => expect(reads).toHaveLength(2));
  await page.answer(1, month(1, "refreshed-author"));
  await vi.waitFor(() => expect(page.text()).toContain("refreshed-author"));
  expect(page.alert()).toBe("");
  await page.leave();

  page = await openAwards();
  await page.leave();
  page = await openAwards();
  await page.answer(3, month(3, "newer-author"));
  await vi.waitFor(() => expect(page.text()).toContain("newer-author"));
  await page.answer(2, month(2, "older-author"));
  await act(() => scheduler.wait(50));
  expect(page.text()).toContain("newer-author");
  expect(page.text()).not.toContain("older-author");
  await page.leave();
});
