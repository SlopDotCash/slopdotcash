// spec/backend/payoutHolds.md, "A new copy replaces the old one only when it is whole and plausible"; spec/backend/payoutHolds.md, "A hold is placed by an administrator, by a refused place or by a listed wallet, once for each cause"; spec/backend/payoutHolds.md, "Only an owner who is a current administrator releases a hold, with a written reason, and never while its listed wallet is still the account's"; spec/frontend/navigation.md, "Administration sections and project selection are parameters of the one Administration page"
import type { PayoutHoldsAnswer, PayoutHoldView } from "@repo/backend/client";
import { Alert, Button, Field, Input, Skeleton, Textarea } from "@repo/ui";
import { useRef, useState } from "react";
import type { PageRuntime } from "../../app/runtime.vibe";
import { isAdminActionAccessLoss } from "../../session/adminAccess.vibe";
import { useRun } from "../setup/proposal/run.ts";
import { acceptList, adminReadMessages, payoutHoldsRead, placeHold, releaseHold } from "./actions.vibe";
import { act, Fact, Facts, LoadFailure } from "./parts.tsx";

export type PayoutHoldsProps = {
  runtime: PageRuntime;
  actorId: string;
  onAccessLost: () => void;
};

const sources: Readonly<Record<PayoutHoldView["source"], string>> = { administrator: "Placed by an administrator", blocked_place: "Asked from a place that cannot be paid", listed_wallet: "Wallet on the Treasury list" };

const reasonLength = { minLength: 10, maxLength: 500 } as const;

type Change = PayoutHoldsProps & { onChanged: (holds: PayoutHoldsAnswer) => void };

function useChange({ runtime, onAccessLost, onChanged }: Change) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef(false);
  const run = async (work: ReturnType<typeof placeHold>, done: () => void) => {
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

function PlaceHold(context: Change) {
  const { busy, error, run } = useChange(context);
  const [githubId, setGithubId] = useState("");
  const [login, setLogin] = useState("");
  const [reason, setReason] = useState("");
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void run(placeHold(context.actorId, githubId.trim(), login.trim(), reason.trim()), () => {
          setGithubId("");
          setLogin("");
          setReason("");
        });
      }}
    >
      <Field label="GitHub account number">
        <Input inputMode="numeric" pattern="[1-9][0-9]*" maxLength={20} required value={githubId} onChange={(event) => setGithubId(event.target.value)} />
      </Field>
      <Field label="GitHub login" hint="Compared with the number when we know the account.">
        <Input maxLength={39} required value={login} onChange={(event) => setLogin(event.target.value)} />
      </Field>
      <Field label="Reason for the hold">
        <Textarea {...reasonLength} required value={reason} onChange={(event) => setReason(event.target.value)} />
      </Field>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <Button type="submit" variant="secondary" className="self-start" loading={busy} disabled={busy}>
        Hold payouts
      </Button>
    </form>
  );
}

function ReleaseHold({ hold, ...context }: Change & { hold: PayoutHoldView }) {
  const { busy, error, run } = useChange(context);
  const [reason, setReason] = useState("");
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void run(releaseHold(context.actorId, hold.id, reason.trim()), () => setReason(""));
      }}
    >
      <Field label="Reason for the release">
        <Textarea {...reasonLength} required value={reason} onChange={(event) => setReason(event.target.value)} />
      </Field>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <Button type="submit" variant="outline" size="sm" className="self-start" loading={busy} disabled={busy}>
        Release hold
      </Button>
    </form>
  );
}

function HoldEntry({ hold, mayRelease, ...context }: Change & { hold: PayoutHoldView; mayRelease: boolean }) {
  return (
    <li className="flex flex-col gap-4 rounded-lg border border-border p-4">
      <Facts>
        <Fact term="Account">{hold.login === null ? hold.githubId : `${hold.githubId} (${hold.login})`}</Fact>
        <Fact term="State">{hold.release === null ? "Held" : "Released"}</Fact>
        <Fact term="Source">{hold.evidence === "" ? sources[hold.source] : `${sources[hold.source]}: ${hold.evidence}`}</Fact>
        <Fact term="Reason">{hold.reason}</Fact>
        <Fact term="Placed">{hold.placedBy === null ? hold.placedAt : `${hold.placedAt} by ${hold.placedBy}`}</Fact>
        {hold.release === null ? null : (
          <Fact term="Release">
            {hold.release.reason} ({hold.release.releasedAt} by {hold.release.releasedBy})
          </Fact>
        )}
      </Facts>
      {hold.release === null && mayRelease ? <ReleaseHold hold={hold} {...context} /> : null}
    </li>
  );
}

function RefusedList({ list, mayRelease, ...context }: Change & { list: NonNullable<PayoutHoldsAnswer["refusedList"]>; mayRelease: boolean }) {
  const { busy, error, run } = useChange(context);
  return (
    <section aria-labelledby="admin-refused-list" className="flex flex-col gap-4 rounded-lg border border-border p-4">
      <h3 id="admin-refused-list" className="font-semibold text-foreground">
        A Treasury list was not taken
      </h3>
      <Facts>
        <Fact term="Names">{list.names}</Fact>
        <Fact term="Other names">{list.aliases}</Fact>
        <Fact term="Wallets">{list.wallets}</Fact>
        <Fact term="Odd rows">{list.strays}</Fact>
        <Fact term="Wallets that could not be read">{list.unreadWallets}</Fact>
        <Fact term="Seen">{list.refusedAt}</Fact>
      </Facts>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {list.accepted ? (
        <p className="text-sm text-muted-foreground">Accepted. It is stored at the next hourly check.</p>
      ) : mayRelease ? (
        <Button type="button" variant="outline" size="sm" className="self-start" loading={busy} disabled={busy} onClick={() => void run(acceptList(context.actorId, list.sha256), () => undefined)}>
          Accept this list
        </Button>
      ) : null}
    </section>
  );
}

export function PayoutHolds(props: PayoutHoldsProps) {
  const { runtime, actorId } = props;
  const [attempt, setAttempt] = useState(0);
  const [changed, setChanged] = useState<PayoutHoldsAnswer | null>(null);
  const read = useRun(runtime, `holds:${actorId}:${attempt}`, () => payoutHoldsRead(actorId), adminReadMessages.holds);
  const shown = changed ?? (read?.status === "done" ? read.value : null);
  const context = { ...props, onChanged: setChanged };
  return (
    <section aria-labelledby="admin-payout-holds" className="flex flex-col gap-6">
      <h2 id="admin-payout-holds" className="text-lg font-semibold text-foreground">
        Payout holds
      </h2>
      {shown !== null ? (
        <>
          <p className="text-sm text-muted-foreground">
            A held account is not paid. Its money stays set aside. {shown.listCheckedAt === null ? "The Treasury list has not been copied yet." : `Treasury list last checked ${shown.listCheckedAt}.`}
          </p>
          <p className="text-sm text-muted-foreground">
            {shown.senders.length === 0 ? "No payment sender has read the holds yet." : `Holds last read by the payment sender: ${shown.senders.map((sender) => `${sender.network} ${sender.readAt}`).join(", ")}.`}
          </p>
          {shown.refusedList === null ? null : <RefusedList list={shown.refusedList} mayRelease={shown.mayRelease} {...context} />}
          <PlaceHold {...context} />
          {shown.holds.length === 0 ? (
            <p className="text-sm text-muted-foreground">No holds</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {shown.holds.map((hold) => (
                <HoldEntry key={hold.id} hold={hold} mayRelease={shown.mayRelease} {...context} />
              ))}
            </ul>
          )}
        </>
      ) : read?.status === "failed" ? (
        <LoadFailure message={read.message} onRetry={() => setAttempt((count) => count + 1)} />
      ) : (
        <Skeleton shape="table" count={3} label="Loading payout holds" />
      )}
    </section>
  );
}
