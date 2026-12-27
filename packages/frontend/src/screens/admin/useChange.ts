// spec/backend/payoutHolds.md, "Only an owner who is a current administrator releases a hold, with a written reason, and never while its listed wallet is still the account's"; spec/cards/payouts.md, "A payee's name is compared with the US Treasury's list, and a possible match waits for an administrator"
import type { Effect } from "effect";
import { useRef, useState } from "react";
import type { PageRuntime, PageServices } from "../../app/runtime.vibe";
import { isAdminActionAccessLoss } from "../../session/adminAccess.vibe";
import { act } from "./parts.tsx";

export const reasonLength = { minLength: 10, maxLength: 500 } as const;

export function useChange<A>({ runtime, onAccessLost, onChanged }: { readonly runtime: PageRuntime; readonly onAccessLost: () => void; readonly onChanged: (value: A) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef(false);
  const run = async (work: Effect.Effect<A, Parameters<typeof isAdminActionAccessLoss>[0], PageServices>, done: () => void) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setBusy(true);
    setError(null);
    const acted = await act(runtime, work, isAdminActionAccessLoss, "The change could not be confirmed.");
    inFlightRef.current = false;
    setBusy(false);
    if (acted.ok) {
      done();
      onChanged(acted.value);
      return;
    }
    setError(acted.message);
    if (acted.accessLost) onAccessLost();
  };
  return { busy, error, run };
}
