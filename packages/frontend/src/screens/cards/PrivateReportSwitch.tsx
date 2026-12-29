// spec/backend/privateReportSetup.md, "The first switch opens one record, and every later one only adds a line"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { listingAfterReportsOpen, reportPage } from "@repo/backend/client";
import { Alert, Button, Skeleton } from "@repo/ui";
import { type ReactNode, useState } from "react";
import { retryOnce, useAction, usePrivateOnce } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { loadPrivateReports, type PrivateReportsAnswer, privateReportsKey, setPrivateReports } from "./privateReports.vibe";

const linkClass = "text-primary underline underline-offset-4";

const notes = {
  "not-administrator": "Only an administrator of this repository can turn on private reports.",
  "slopbot-missing": "Install Slopbot on this repository first. Then you can turn on private reports.",
  "not-public": "Private reports need a public repository.",
} as const;

function Switch({ view, busy, onSwitch }: { view: PrivateReportsAnswer; busy: boolean; onSwitch: (on: boolean) => void }) {
  if (view.reader !== "administrator") return <p>{notes[view.reader]}</p>;
  if (view.listedAs !== null)
    return (
      <p>
        This repository has a project on Slop Cash, so its reports are set on <a href={`/projects/${view.listedAs}/manage`} className={linkClass}>that project</a>.
      </p>
    );
  const page = reportPage(view.repo);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 basis-56">
          {view.on ? (
            <>
              On. Reports are sent from <a href={page} className={linkClass}>slop.cash{page}</a>, and you read them in <a href="/inbox" className={linkClass}>your inbox</a>.
            </>
          ) : (
            "Off. This repository takes no new private reports here."
          )}
        </p>
        <Button variant={view.on ? "outline" : "primary"} loading={busy} onClick={() => onSwitch(!view.on)}>
          {view.on ? "Turn off reports" : "Turn on reports"}
        </Button>
      </div>
      <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
        <li>Anyone signed in with GitHub can send you a security problem in private. It is checked for spam and missing proof before it reaches you.</li>
        <li>You pay nothing and offer no reward. At most five new reports a day are taken.</li>
        <li>Turning it off stops new reports. The ones you have stay in your inbox.</li>
        <li>Your repository is not listed on Slop Cash by this.{listingAfterReportsOpen ? "" : " If you want it listed soon, list it first: with private reports on here, listing opens in early January 2027."}</li>
      </ul>
    </>
  );
}

export function PrivateReportSwitch({ runtime, actor, repository }: { runtime: PageRuntime; actor: string; repository: string }) {
  const key = privateReportsKey(actor, repository);
  const read = usePrivateOnce(runtime, key, () => loadPrivateReports(actor, repository));
  const [changed, setChanged] = useState<PrivateReportsAnswer>();
  const { busy, error, notice, setNotice, act } = useAction(runtime, "That was not saved. Try again.");
  const onSwitch = (on: boolean) =>
    act(setPrivateReports(actor, repository, on), (view) => {
      setChanged(view);
      setNotice(on ? "Private reports are on." : "Private reports are off.");
    });
  let shown: ReactNode;
  if (read.status === "running") shown = <Skeleton shape="form" count={1} label="Checking private reports" />;
  else if (read.status === "failed")
    shown = (
      <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => retryOnce(runtime, key)}>Retry</Button>}>
        {read.message}
      </Alert>
    );
  else shown = <Switch view={changed ?? read.value} busy={busy} onSwitch={onSwitch} />;
  return (
    <section aria-label="Private security reports" className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold text-foreground">Private security reports</h2>
      <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">{shown}</div>
      <div aria-live="polite" className="contents">
        {notice ? <p role="status" className="font-medium">{notice}</p> : null}
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
    </section>
  );
}
