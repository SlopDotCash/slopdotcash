// spec/slopbot/cardGate.md, "Story: Ask a new contributor to save a card, and record what a maintainer decided"
import { githubFake } from "@repo/platform/testing/github";
import { asFetch } from "@repo/platform/testing/quotes";

export interface CardRepo {
  readonly name: string;
  readonly path: string;
  readonly repositoryId: number;
}

export type CardGitHub = ReturnType<typeof cardGitHub>;

type Permission = "admin" | "write" | "triage" | "none";

/** @throws {never} */
export function cardGitHub(now: () => number, ownerId: number, maintainerId: number, installId: number) {
  const fake = githubFake({ now });
  const { world } = fake;
  let serial = 1000;
  let hidingMembers = false;
  const nextId = () => {
    serial += 1;
    return serial;
  };
  world.addUser({ id: ownerId, login: "ada" });
  world.addUser({ id: maintainerId, login: "mona" });
  world.addInstallation({ id: installId, account: "ada", repositories: "all", permissions: { contents: "read", metadata: "read", issues: "write", pull_requests: "write" } });
  return {
    fake,
    /** @throws {never} */
    fetch: (async (input: Parameters<typeof globalThis.fetch>[0], init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      const named = /^Bearer app:(\d+)$/u.exec(headers.get("authorization") ?? "")?.[1];
      headers.set("authorization", `Bearer ${fake.tokens.installation(named === undefined ? installId : Number(named))}`);
      const answer = await asFetch(fake.handler)(input, { ...init, headers });
      if (!hidingMembers || answer.status !== 200) return answer;
      return new Response((await answer.text()).replaceAll('"author_association":"MEMBER"', '"author_association":"CONTRIBUTOR"'), { status: answer.status, headers: answer.headers });
    }) as typeof globalThis.fetch,
    botId: fake.app.bot.id,
    /** @throws {never} */
    nextId(): number {
      return nextId();
    },
    /** @throws {never} */
    repo(name: string, id: number = nextId(), hidden = false): CardRepo {
      world.addRepo({ id, owner: "ada", name, private: hidden });
      world.addCommit(`ada/${name}`, { message: "Start", author: "ada" });
      world.setPermission(`ada/${name}`, "mona", "write");
      return { name, path: `ada/${name}`, repositoryId: id };
    },
    /** @throws {never} */
    organization(id: number, login: string, installation: number): void {
      world.addOrg({ id, login });
      world.addInstallation({ id: installation, account: login, repositories: "all", permissions: { contents: "read", metadata: "read", members: "read", pull_requests: "read" } });
    },
    /** @throws {never} */
    joinPrivately(organization: string, login: string): void {
      world.addMember(organization, login);
      hidingMembers = true;
    },
    /** @throws {never} */
    transfer(repo: CardRepo, owner: string): CardRepo {
      world.renameRepo(repo.path, `${owner}/${repo.name}`);
      return { ...repo, path: `${owner}/${repo.name}` };
    },
    /** @throws {never} */
    user(login: string, type: "User" | "Bot" = "User"): number {
      return world.addUser({ id: nextId(), login, type }).id;
    },
    /** @throws {never} */
    pull(repo: CardRepo, author: string, title: string, draft = false): number {
      const branch = `${author}-${nextId()}`;
      const base = world.repo(repo.path).branches.get("main") ?? "";
      const headSha = world.addCommit(repo.path, { branch, parents: [base], message: title, author, files: { [`${branch}.txt`]: title } });
      return world.addPull({ repo: repo.path, author, title, body: "", createdAt: new Date(now()).toISOString(), headSha, commits: [headSha], headRef: branch, draft });
    },
    /** @throws {never} */
    answersWanted(repo: CardRepo, number: number): void {
      const issue = world.addIssue({ repo: repo.path, author: "mona", title: `Wanted ${number}` });
      world.addLabel(repo.path, { name: "slop-wanted" });
      world.record(world.item(repo.path, issue), "labeled", world.account("mona"), { label: { name: "slop-wanted" } });
      const { timeline } = world.item(repo.path, issue);
      const labelled = timeline.at(-1);
      if (labelled !== undefined) timeline[timeline.length - 1] = { ...labelled, createdAt: new Date(now() - 60_000).toISOString() };
      Object.assign(world.pull(repo.path, number), { body: `Closes #${issue}` });
    },
    /** @throws {never} */
    merge(repo: CardRepo, number: number): void {
      world.mergePull(repo.path, number, { by: "mona" });
    },
    /** @throws {never} */
    commit(repo: CardRepo, author: string, message: string): void {
      world.addCommit(repo.path, { author, message });
    },
    /** @throws {never} */
    unlinkedCommit(repo: CardRepo, unlinkedAuthor: { readonly name: string; readonly email: string }, message: string): void {
      world.addCommit(repo.path, { unlinkedAuthor, message });
    },
    /** @throws {never} */
    landOnBranch(repo: CardRepo, number: number, branch: string, from: string = repo.path): void {
      const sha = world.addCommit(repo.path, { branch, parents: [world.repo(repo.path).branches.get("main") ?? ""], author: "mona", message: `Rework of #${number}` });
      world.addTimelineEvent(repo.path, number, { event: "referenced", actor: "mona", commit_id: sha, commit_url: `${fake.authority}/repos/${from}/commits/${sha}` });
    },
    /** @throws {never} */
    changeClose(repo: CardRepo, number: number, change: { readonly later?: number; readonly commit?: string; readonly viaApp?: string }): void {
      const event = world.pull(repo.path, number).timeline.findLast((entry) => entry.event === "closed");
      if (event === undefined) return;
      Object.assign(event, {
        createdAt: new Date(Date.parse(event.createdAt) + (change.later ?? 0)).toISOString(),
        details: {
          ...event.details,
          ...(change.commit === undefined ? {} : { commit_id: change.commit }),
          ...(change.viaApp === undefined ? {} : { performed_via_github_app: { id: 1, slug: change.viaApp } }),
        },
      });
    },
    /** @throws {never} */
    comment(repo: CardRepo, number: number, author: string, body: string): void {
      world.addComment(repo.path, number, { author, body });
    },
    /** @throws {never} */
    review(repo: CardRepo, number: number, author: string, body: string): void {
      world.addReview(repo.path, number, { author, state: "COMMENTED", body });
    },
    /** @throws {never} */
    event(repo: CardRepo, number: number, event: string, actor: string, details: Readonly<Record<string, unknown>> = {}): void {
      world.addTimelineEvent(repo.path, number, { event, actor, createdAt: new Date(now()).toISOString(), ...details });
    },
    /** @throws {never} */
    retitle(repo: CardRepo, number: number, title: string): void {
      const pull = world.pull(repo.path, number);
      world.addTimelineEvent(repo.path, number, { event: "renamed", actor: pull.author.login, createdAt: new Date(now()).toISOString(), rename: { from: pull.title, to: title } });
      Object.assign(pull, { title });
    },
    /** @throws {never} */
    incompleteSearch(): void {
      fake.alterNext("/search/issues", () => Response.json({ total_count: 0, incomplete_results: true, items: [] }));
    },
    /** @throws {never} */
    readsOf(match: RegExp): number {
      return fake.requests.filter((request) => match.test(request.url)).length;
    },
    /** @throws {never} */
    member(repo: CardRepo, login: string): void {
      world.setPermission(repo.path, login, "write");
    },
    /** @throws {never} */
    uninstallFrom(repo: CardRepo): void {
      const installation = world.installation(installId);
      if (installation === undefined) return;
      const others = world.repositories().map((entry) => entry.id).filter((id) => id !== repo.repositoryId);
      Object.assign(installation, { repositories: new Set(others) });
    },
    /** @throws {never} */
    installEverywhere(): void {
      Object.assign(world.installation(installId) ?? {}, { repositories: "all" });
    },
    /** @throws {never} */
    installationOf(owner: string, name: string): string | undefined {
      const repo = world.findRepo(`${owner}/${name}`);
      const installation = world.installation(installId);
      return repo !== undefined && installation !== undefined && world.covers(installation, repo) ? String(installId) : undefined;
    },
    /** @throws {never} */
    pushHead(repo: CardRepo, number: number): void {
      world.setBranch(repo.path, "main", world.pull(repo.path, number).headSha);
    },
    /** @throws {never} */
    push(repo: CardRepo, number: number, message: string): void {
      const pull = world.pull(repo.path, number);
      const headSha = world.addCommit(repo.path, { branch: pull.headRef, parents: [pull.headSha], message, author: pull.author.login, files: { "more.txt": message } });
      Object.assign(pull, { headSha, commits: [...pull.commits, headSha] });
    },
    /** @throws {never} */
    toDraft(repo: CardRepo, number: number): void {
      Object.assign(world.pull(repo.path, number), { draft: true });
    },
    /** @throws {never} */
    permission(repo: CardRepo, login: string, permission: Permission): void {
      world.setPermission(repo.path, login, permission);
    },
    /** @throws {never} */
    rename(repo: CardRepo, name: string): void {
      world.renameRepo(repo.path, name);
    },
    /** @throws {never} */
    hide(repo: CardRepo, hidden = true): void {
      Object.assign(world.repo(repo.path), { private: hidden });
    },
    /** @throws {never} */
    createdAt(repo: CardRepo, millis: number): void {
      Object.assign(world.repo(repo.path), { createdAt: new Date(millis).toISOString() });
    },
    /** @throws {never} */
    deleteAuthor(repo: CardRepo, number: number): void {
      Object.assign(world.pull(repo.path, number), { author: world.findAccount("ghost") ?? world.addUser({ id: 10_137, login: "ghost" }) });
    },
    /** @throws {never} */
    loseReply(match: string | RegExp): void {
      fake.alterNext(match, () => new Response("{}", { status: 502 }));
    },
    /** @throws {never} */
    fail(match: string | RegExp, status: number, times: number): void {
      for (let failure = 0; failure < times; failure++) fake.failNext(match, { status });
    },
    /** @throws {never} */
    renamedInPermission(login: string, id: number): void {
      fake.alterNext(new RegExp(`/collaborators/${login}/permission`, "u"), () => Response.json({ permission: "read", user: { id } }));
    },
    /** @throws {never} */
    hang(match: RegExp): void {
      fake.alterNext(match, () => new Promise<Response>(() => {}));
    },
    /** @throws {never} */
    forgetFailures(): void {
      fake.forgetFailures();
    },
    /** @throws {never} */
    limit(match: RegExp): void {
      fake.failNext(match, { rateLimit: { secondary: false, retryAfterSeconds: 60 } });
    },
    /** @throws {never} */
    pushAs(repo: CardRepo, number: number, unlinkedAuthor: { readonly name: string; readonly email: string }, message: string): void {
      const pull = world.pull(repo.path, number);
      const headSha = world.addCommit(repo.path, { branch: pull.headRef, parents: [pull.headSha], message, unlinkedAuthor, files: { "named.txt": message } });
      Object.assign(pull, { headSha, commits: [...pull.commits, headSha] });
    },
    /** @throws {never} */
    view(repo: CardRepo, number: number) {
      const pull = world.pull(repo.path, number);
      return { state: pull.state, labels: pull.labels.map((label) => label.name), comments: pull.comments.map((comment) => comment.body) };
    },
    /** @throws {never} */
    async setState(repo: CardRepo, number: number, login: string, state: "open" | "closed"): Promise<number> {
      const answer = await asFetch(fake.handler)(`${fake.authority}/repos/${repo.path}/pulls/${number}`, {
        method: "PATCH",
        headers: { authorization: `Bearer ${fake.tokens.user(login)}`, "content-type": "application/json", "user-agent": "card-journeys" },
        body: JSON.stringify({ state }),
      });
      return answer.status;
    },
  };
}
