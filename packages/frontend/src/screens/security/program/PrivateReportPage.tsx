// spec/backend/privateReportSetup.md, "The report page opens only while a report could be sent"; spec/security/privateReports.md, "Story: Take private reports for a repository without listing it"
import { reportPage } from "@repo/backend/client";
import { Alert, Button, ExternalLink, PageHeader, Skeleton } from "@repo/ui";
import { ShieldCheck } from "lucide-react";
import { retryOnce, usePrivateOnce } from "../../../app/hooks.ts";
import { PageShell } from "../../../app/PageShell.tsx";
import type { PageRuntime } from "../../../app/runtime.vibe";
import { loadReportPage, reportPageKey } from "../../cards/privateReports.vibe";
import { ReportForm } from "./ReportForm.tsx";
import { programRuntime } from "./runtime.vibe";

const linkClass = "text-primary underline underline-offset-4";

function Open({ runtime, repo, projectId }: { runtime: PageRuntime; repo: string; projectId: string }) {
  return (
    <>
      <ul className="flex list-disc flex-col gap-2 pl-5">
        <li>There is no reward for a report here.</li>
        <li>It stays private between you, the repository&apos;s administrators and Slop Cash, which checks it for spam and missing proof first.</li>
        <li>Include steps or code the maintainer can run to see the problem.</li>
      </ul>
      <section aria-label="Private report" className="rounded-lg border border-border bg-card p-6 text-card-foreground">
        <ReportForm runtime={runtime} section={programRuntime(runtime)} project={{ id: projectId, slug: projectId, name: repo, security: { reportDeposit: false } }} here={reportPage(repo)} />
      </section>
    </>
  );
}

export function PrivateReportPage({ runtime, owner, repo }: { runtime: PageRuntime; owner: string; repo: string }) {
  const path = `${owner}/${repo}`;
  const key = reportPageKey(path);
  const read = usePrivateOnce(runtime, key, () => loadReportPage(path));
  const name = read.status === "done" && read.value !== undefined ? read.value.repo : path;
  return (
    <PageShell width="md" gap="8">
      <PageHeader title="Report a security problem" icon={<ShieldCheck className="size-6 text-primary" />} />
      <p>
        To the maintainers of{" "}
        <ExternalLink href={`https://github.com/${name}`} className={linkClass}>
          {name}
        </ExternalLink>
        .
      </p>
      {read.status === "running" ? (
        <Skeleton shape="form" count={3} label="Checking this repository" />
      ) : read.status === "failed" ? (
        <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => retryOnce(runtime, key)}>Retry</Button>}>
          {read.message}
        </Alert>
      ) : read.value === undefined ? (
        <Alert variant="warn">This repository is not taking private reports on Slop Cash. Look for a security policy on its GitHub page.</Alert>
      ) : (
        <Open runtime={runtime} repo={read.value.repo} projectId={read.value.projectId} />
      )}
    </PageShell>
  );
}
