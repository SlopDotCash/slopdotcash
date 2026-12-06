// spec/frontend/recordPages.md, "A failed record read shows unavailable with retry and never empty receipts, and remount drops pending answers"; spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { Alert, Button, Label, PageHeader, Select, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@repo/ui";
import { Users } from "lucide-react";
import { useState } from "react";
import { retryOnce, useOnce } from "../../app/hooks.ts";
import { PageShell } from "../../app/PageShell.tsx";
import type { PageRuntime } from "../../app/runtime.vibe";
import { loadRecruitingDirectory, type RecruitingMember } from "../../reads/recruiting.vibe";
import { Chip } from "../admin/parts.tsx";
import { formatDate } from "../projects/summary.ts";

const link = "text-primary underline underline-offset-4";

function matchesFilter(member: RecruitingMember, language: string, project: string): boolean {
  const languageOk = language === "" || member.languages.some((entry) => entry.toLowerCase() === language.toLowerCase());
  const projectOk = project === "" || member.projects.some((entry) => entry.toLowerCase() === project.toLowerCase());
  return languageOk && projectOk;
}

export function RecruitingDirectoryPage({ runtime }: { runtime: PageRuntime }) {
  const state = useOnce(runtime, "recruiting-directory", () => loadRecruitingDirectory());
  const [language, setLanguage] = useState("");
  const [project, setProject] = useState("");

  const filtered = state.status === "done" ? state.value.members.filter((member) => matchesFilter(member, language, project)) : [];

  return (
    <PageShell width="lg" gap="6">
      <PageHeader title="Recruiting directory" icon={<Users aria-hidden />} />
      {state.status === "running" ? (
        <Skeleton shape="table" label="Loading recruiting directory" />
      ) : state.status === "failed" ? (
        <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => retryOnce(runtime, "recruiting-directory")}>Try again</Button>}>
          The recruiting directory could not be loaded. Please try again shortly.
        </Alert>
      ) : state.value.members.length === 0 ? (
        <section aria-label="No opted-in contributors" className="flex flex-col gap-3 rounded-lg border border-border bg-card p-6">
          <p className="text-sm leading-prose text-muted-foreground">
            No contributors have opted in to employer introductions yet. Opt-in is off by default in <a href="/account" className={link}>Account settings</a>, and employer introduction requests route exclusively through Slop Inbox without exposing any email address.
          </p>
        </section>
      ) : (
        <div data-ui-reveal="" className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="recruiting-filter-language" className="text-xs font-bold">Language</Label>
              <Select id="recruiting-filter-language" value={language} onChange={(event) => setLanguage(event.target.value)}>
                <option value="">All languages</option>
                {state.value.languages.map((entry) => (
                  <option key={entry} value={entry}>{entry}</option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="recruiting-filter-project" className="text-xs font-bold">Project</Label>
              <Select id="recruiting-filter-project" value={project} onChange={(event) => setProject(event.target.value)}>
                <option value="">All projects</option>
                {state.value.projects.map((entry) => (
                  <option key={entry} value={entry}>{entry}</option>
                ))}
              </Select>
            </div>
          </div>
          {filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground">No opted-in contributors match the selected filters.</p>
          ) : (
            <Table label="Opted-in contributors">
              <TableHeader>
                <TableRow>
                  <TableHead>Contributor</TableHead>
                  <TableHead>Languages</TableHead>
                  <TableHead>Projects</TableHead>
                  <TableHead>Note</TableHead>
                  <TableHead className="whitespace-nowrap">Opted in</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((member) => (
                  <TableRow key={member.githubId}>
                    <TableCell className="whitespace-nowrap">
                      <a href={`/contributors/${encodeURIComponent(member.login)}`} className={link}>
                        {member.login}
                      </a>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1.5">
                        {member.languages.length === 0 ? <span className="text-xs text-muted-foreground">—</span> : member.languages.map((lang) => <Chip key={lang}>{lang}</Chip>)}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-2 text-xs">
                        {member.projects.length === 0
                          ? <span className="text-muted-foreground">—</span>
                          : member.projects.map((projectId) => (
                              <a key={projectId} href={`/projects/${encodeURIComponent(projectId)}`} className={link}>
                                {projectId}
                              </a>
                            ))}
                      </div>
                    </TableCell>
                    <TableCell className="max-w-sm text-xs text-muted-foreground">{member.note || "—"}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatDate(member.optedInAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <p className="text-xs text-muted-foreground">
            Introduction requests are delivered through Slop Inbox from each contributor&apos;s profile. Email addresses are never shown.
          </p>
        </div>
      )}
    </PageShell>
  );
}
