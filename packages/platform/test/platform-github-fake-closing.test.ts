import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

const api = "https://api.github.com";

const closingQuery = `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    pulls: pullRequests(first: 20) { nodes { number closingIssuesReferences(first: 10) { nodes { number } } } }
    issue(number: 1) { closedByPullRequestsReferences(first: 10, includeClosedPrs: true) { nodes { number } } }
  }
}`;

interface ClosingAnswer {
  readonly data: {
    readonly repository: {
      readonly pulls: { readonly nodes: ReadonlyArray<{ readonly number: number; readonly closingIssuesReferences: { readonly nodes: ReadonlyArray<{ readonly number: number }> } }> };
      readonly issue: { readonly closedByPullRequestsReferences: { readonly nodes: ReadonlyArray<{ readonly number: number }> } };
    };
  };
}

describe("GitHub fake closing keywords", () => {
  it('links an issue the way GitHub does: a keyword may be followed by a colon, and only a pull request into the default branch links (spec/slopbot/submissionFeeGate.md, "A paid fee runs the held review, and Slopbot sets only a due outcome on a paid row")', async () => {
    const fake = githubFake();
    const world = fake.world;
    world.addUser({ id: 900001, login: "maintainer" });
    world.addUser({ id: 900002, login: "contributor" });
    world.addRepo({ id: 4001, owner: "maintainer", name: "app", defaultBranch: "develop" });
    world.addIssue({ repo: "maintainer/app", number: 1, author: "maintainer", title: "Wanted work" });
    const pull = (number: number, body: string, baseRef?: string) =>
      world.addPull({ repo: "maintainer/app", number, author: "contributor", body, ...(baseRef === undefined ? {} : { baseRef }) });
    pull(2, "Fixes #1");
    pull(3, "Fixes: #1");
    pull(4, "Closes: maintainer/app#1");
    pull(5, "RESOLVES: #1");
    pull(6, "Fixes #1", "release");
    pull(7, "Prefixes: #1");

    const response = await fake.fetch(`${api}/graphql`, {
      method: "POST",
      headers: { authorization: `Bearer ${fake.tokens.user("maintainer")}`, "content-type": "application/json" },
      body: JSON.stringify({ query: closingQuery, variables: { owner: "maintainer", name: "app" } }),
    });
    expect(response.status).toBe(200);
    const answer = (await response.json()) as ClosingAnswer;
    const closing = Object.fromEntries(answer.data.repository.pulls.nodes.map((node) => [node.number, node.closingIssuesReferences.nodes.map((issue) => issue.number)]));
    expect(closing).toEqual({ 2: [1], 3: [1], 4: [1], 5: [1], 6: [], 7: [] });
    expect(answer.data.repository.issue.closedByPullRequestsReferences.nodes.map((node) => node.number).sort((a, b) => a - b)).toEqual([2, 3, 4, 5]);
  });
});

describe("GitHub fake OAuth authorize redirect", () => {
  it('refuses a redirect_uri that passes the scheme check but is not a URL, instead of throwing (spec/backend/identity.md, "The callback claims a pending flow once and clears its verifier before contacting GitHub")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900012, login: "maintainer" });
    const authorize = (redirect: string) => fake.fetch(`https://github.com/login/oauth/authorize?client_id=Iv1.slop-fake&login=maintainer&redirect_uri=${encodeURIComponent(redirect)}&code_challenge=challenge&code_challenge_method=S256&state=s`, { redirect: "manual" });
    expect((await authorize("https://")).status).toBe(400);
    expect((await authorize("https://[::1")).status).toBe(400);
    const consented = await authorize("https://example.test/callback");
    expect(consented.status).toBe(302);
    expect(consented.headers.get("location")).toContain("https://example.test/callback?code=");
  });
});
