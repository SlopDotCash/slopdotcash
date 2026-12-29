// @vitest-environment happy-dom
// spec/slopbot/cardPages.md, "Every setup action needs write access now, and a waive counts before Slopbot has said so on GitHub"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { ProjectWallet, Trusted } from "../src/screens/cards/CardSetupPage.tsx";
import type { CardRepositoryView } from "../src/screens/cards/cards.vibe";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const view: CardRepositoryView = {
  on: true,
  repository: "octo/engine",
  repositoryId: 42,
  enabled: true,
  enabledSince: null,
  testMode: false,
  told: true,
  trusted: [],
  pulls: [],
  earning: { status: "earns", waitingMinor: 0, readyMinor: 0, monthMinor: 0, pausedUntil: null },
  deposits: { offered: true, wallet: null, monthMinor: 0, totalMinor: 0 },
};

it("locks the card setup typing fields while a save is in flight", () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const render = (busy: boolean) => {
    act(() => {
      root.render(
        <>
          <ProjectWallet actor="7" view={view} busy={busy} save={() => {}} answer={{ notice: "", refused: "", notCleared: "" }} />
          <Trusted actor="7" view={view} busy={busy} save={() => {}} />
        </>,
      );
    });
  };
  render(false);
  const inputs = [...host.querySelectorAll<HTMLInputElement>("form input")];
  expect(inputs).toHaveLength(2);
  expect(inputs.every((input) => !input.disabled)).toBe(true);
  render(true);
  expect(inputs.every((input) => input.disabled)).toBe(true);
  act(() => {
    root.unmount();
  });
  host.remove();
});
