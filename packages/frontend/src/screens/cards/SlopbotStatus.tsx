// spec/slopbot/cardPages.md, "Setup asks for Slopbot only where it is missing"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { ExternalLink, Skeleton } from "@repo/ui";
import { usePrivateOnce } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { slopbotInstallUrl } from "../setup/fields/slopbot.ts";
import { loadPrivateReports, privateReportsKey } from "./privateReports.vibe";

const linkClass = "text-primary underline underline-offset-4";

export function InstallSlopbot({ on = "the repository" }: { readonly on?: string }) {
  return (
    <>
      Slopbot has to be on {on} first.{" "}
      <ExternalLink href={slopbotInstallUrl} className={linkClass}>
        Install Slopbot on GitHub
      </ExternalLink>
    </>
  );
}

export function SlopbotStatus({ runtime, actor, repository }: { runtime: PageRuntime; actor: string; repository: string }) {
  const read = usePrivateOnce(runtime, privateReportsKey(actor, repository), () => loadPrivateReports(actor, repository));
  if (read.status === "running") return <Skeleton label="Checking for Slopbot" className="h-6 w-64" />;
  const reader = read.status === "failed" ? "not-public" : read.value.reader;
  switch (reader) {
    case "administrator":
    case "not-administrator":
      return <p>Slopbot is on {repository}.</p>;
    case "slopbot-missing":
      return (
        <p>
          <InstallSlopbot on={repository} />, then reload this page.
        </p>
      );
    case "not-public":
      return (
        <p>
          <InstallSlopbot />
        </p>
      );
    default: {
      const _exhaustive: never = reader;
      return _exhaustive;
    }
  }
}
