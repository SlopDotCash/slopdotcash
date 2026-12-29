// @vitest-environment happy-dom
// spec/settlement/prizePots.md, "The sponsor follows a picks list to its signature or its refusal"
import type { PrizePot } from "@repo/settlement/client";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { CreationHash, PicksForm } from "../src/screens/prizes/PrizeSponsorControls.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const pot = { id: "pz_1", chain: { picksBatches: 0 } } as unknown as PrizePot;

it("locks the picks rows and creation hash while a submission is in flight", () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const render = (busy: boolean) => {
    act(() => {
      root.render(
        <>
          <PicksForm
            section={{} as never}
            pot={pot}
            now={0}
            actor="7"
            wallet={undefined}
            busy={busy}
            act={() => {}}
            reload={() => {}}
            followMs={0}
            stepWaitMs={0}
            symbol="USDC"
            registrationRefusal=""
            setRegistrationRefusal={() => {}}
          />
          <CreationHash pot={pot} actor="7" busy={busy} act={() => {}} reload={() => {}} />
        </>,
      );
    });
  };
  render(false);
  const inputs = [...host.querySelectorAll<HTMLInputElement>("input")];
  expect(inputs).toHaveLength(4);
  expect(inputs.every((input) => !input.disabled)).toBe(true);
  render(true);
  expect(inputs.every((input) => input.disabled)).toBe(true);
  act(() => {
    root.unmount();
  });
  host.remove();
});
