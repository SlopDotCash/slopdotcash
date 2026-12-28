// spec/frontend/recordPages.md, "A failed record read shows unavailable with retry and never empty receipts, and remount drops pending answers"; spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"; spec/backend/recruitingOptIn.md, "Story: Request an employer introduction strictly via Slop Inbox"
import { Alert, Button, Label, PageHeader, Select, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@repo/ui";
import { Users } from "lucide-react";
import { retryOnce, useOnce } from "../../app/hooks.ts";
import { PageShell } from "../../app/PageShell.tsx";
import type { PageRuntime } from "../../app/runtime.vibe";
import { loadRecruitingDirectory, type RecruitingMember } from "../../reads/recruiting.vibe";
import { Chip } from "../admin/parts.tsx";
import { useQuery, writeQuery } from "../points/query.ts";
import { formatDate } from "../projects/summary.ts";

const link = "text-primary underline underline-offset-4";

export const recruitingDirectoryLimit = 200;

/** @throws {never} */
export function recruitingDirectoryAtLimit(memberCount: number): boolean {
  return memberCount >= recruitingDirectoryLimit;
}

function matchesFilter(member: RecruitingMember, language: string, project: string): boolean {
  const languageOk = language === "" || member.languages.some((entry) => entry.toLowerCase() === language.toLowerCase());
  const projectOk = project === "" || member.projects.some((entry) => entry.toLowerCase() === project.toLowerCase());
  return languageOk && projectOk;
}

export function RecruitingDirectoryPage({ runtime }: { runtime: PageRuntime }) {
  const { params } = useQuery();
  const language = params.get("language")?.trim() ?? "";
  const project = params.get("project")?.trim() ?? "";
  const hasFilter = language !== "" || project !== "";
  const cacheKey = hasFilter ? `recruiting-directory:${language.toLowerCase()}:${project.toLowerCase()}` : "recruiting-directory";
  const state = useOnce(runtime, cacheKey, () => loadRecruitingDirectory(hasFilter ? { language, project } : undefined));

  const filtered = state.status === "done" ? state.value.members.filter((member) => matchesFilter(member, language, project)) : [];
  const selectedLanguage = state.status === "done" ? (state.value.languages.find((entry) => entry.toLowerCase() === language.toLowerCase()) ?? language) : language;
  const selectedProject = state.status === "done" ? (state.value.projects.find((entry) => entry.toLowerCase() === project.toLowerCase()) ?? project) : project;
  const hasAnyOptedIn = state.status === "done" && (hasFilter || state.value.members.length > 0 || state.value.languages.length > 0 || state.value.projects.length > 0);

  return (
    <PageShell width="lg" gap="6">
      <PageHeader title="Recruiting directory" icon={<Users aria-hidden />} />
      {state.status === "running" ? (
        <Skeleton shape="table" label="Loading recruiting directory" />
      ) : state.status === "failed" ? (
        <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => retryOnce(runtime, cacheKey)}>Try again</Button>}>
          The recruiting directory could not be loaded. Please try again shortly.
        </Alert>
      ) : !hasAnyOptedIn ? (
        <section aria-label="No opted-in contributors" className="flex flex-col gap-3 rounded-lg border border-border bg-card p-6">
          <p className="text-sm leading-prose text-muted-foreground">
            No contributors have opted in to employer introductions yet. Opt-in is off by default in <a href="/account#recruiting" className={link}>Account settings</a>, and employer introduction requests route exclusively through Slop Inbox without exposing any email address.
          </p>
        </section>
      ) : (
        <div data-ui-reveal="" className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="recruiting-filter-language" className="text-xs font-bold">Language</Label>
              <Select id="recruiting-filter-language" value={selectedLanguage} onChange={(event) => writeQuery({ language: event.target.value })}>
                <option value="">All languages</option>
                {selectedLanguage !== "" && !state.value.languages.includes(selectedLanguage) ? (
                  <option value={selectedLanguage}>{selectedLanguage}</option>
                ) : null}
                {state.value.languages.map((entry) => (
                  <option key={entry} value={entry}>{entry}</option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="recruiting-filter-project" className="text-xs font-bold">Project</Label>
              <Select id="recruiting-filter-project" value={selectedProject} onChange={(event) => writeQuery({ project: event.target.value })}>
                <option value="">All projects</option>
                {selectedProject !== "" && !state.value.projects.includes(selectedProject) ? (
                  <option value={selectedProject}>{selectedProject}</option>
                ) : null}
                {state.value.projects.map((entry) => (
                  <option key={entry} value={entry}>{entry}</option>
                ))}
              </Select>
            </div>
          </div>
          {recruitingDirectoryAtLimit(state.value.members.length) ? (
            <Alert>Showing at most the {recruitingDirectoryLimit} most recently opted-in contributors; earlier contributors may not be listed. Filtering searches only the contributors shown here.</Alert>
          ) : null}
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
