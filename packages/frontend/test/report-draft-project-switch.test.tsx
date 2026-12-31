// @vitest-environment happy-dom
// spec/frontend/drafts.md, "A draft belongs to one account and project"; spec/frontend/composition.md, "The active draft and navigation share one authenticated actor"
import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { pageRuntime } from "../src/app/runtime.vibe";
import { ReportForm } from "../src/screens/security/program/ReportForm.tsx";
import { programRuntime } from "../src/screens/security/program/runtime.vibe";
import { BrowserSession } from "../src/session/browserSession.vibe";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const alpha = { id: "alpha", slug: "alpha", name: "Alpha" };
const beta = { id: "beta", slug: "beta", name: "Beta" };

vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
  const { pathname } = new URL(new Request(input, init).url);
  return Promise.resolve(pathname === "/api/v1/project-session" ? Response.json({ session: { githubId: "7", githubLogin: "octocat", admin: false } }) : Response.json({ error: "not_found" }, { status: 404 }));
});

it("never shows one project's report draft in another project's form", async () => {
  sessionStorage.setItem(
    "slop-report-compose:7:alpha",
    JSON.stringify({ draft: { summary: "Alpha-only finding", description: "Alpha-only detail", severity: "", cvss: "", cwe: "", proofName: "", proofText: "" }, key: "alpha-key", attempted: false }),
  );
  const runtime = pageRuntime({ kind: "Project", projectId: alpha.id, cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" });
  await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
  const section = programRuntime(runtime);
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(() => Promise.resolve(root.render(<ReportForm runtime={runtime} section={section} project={alpha} />)));
  await vi.waitFor(() => expect(host.innerHTML).toContain("Alpha-only finding"));
  await act(() => Promise.resolve(root.render(<ReportForm runtime={runtime} section={section} project={beta} />)));
  expect(host.innerHTML).not.toContain("Alpha-only finding");
  await vi.waitFor(() => expect(host.textContent).toContain("Summary"));
  expect(host.innerHTML).not.toContain("Alpha-only finding");
  await act(() => Promise.resolve(root.unmount()));
  host.remove();
  await runtime.dispose();
});
