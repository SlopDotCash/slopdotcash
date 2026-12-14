import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

const api = "https://api.github.com";

interface SearchAnswer {
  readonly data?: { readonly search: { readonly issueCount: number } };
  readonly errors?: ReadonlyArray<{ readonly message: string }>;
}

describe("GitHub fake GraphQL string literals", () => {
  it('reads a block string the way GitHub does: escaped triple quotes, common-indent dedent, and kept single-line spaces, and refuses a bad escape as a parse error (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    const world = fake.world;
    world.addUser({ id: 900001, login: "maintainer" });
    world.addRepo({ id: 4001, owner: "maintainer", name: "app", defaultBranch: "develop" });
    world.addIssue({ repo: "maintainer/app", number: 1, author: "maintainer", title: 'say """hi""" now' });

    const ask = async (query: string): Promise<SearchAnswer> => {
      const response = await fake.fetch(`${api}/graphql`, {
        method: "POST",
        headers: { authorization: `Bearer ${fake.tokens.user("maintainer")}`, "content-type": "application/json" },
        body: JSON.stringify({ query }),
      });
      expect(response.status).toBe(200);
      return (await response.json()) as SearchAnswer;
    };
    const count = async (query: string): Promise<number | undefined> => (await ask(query)).data?.search.issueCount;

    // An escaped triple quote is content, not the end of the block string.
    expect(await count('query { search(query: """say \\"""hi\\""" repo:maintainer/app is:issue""", type: ISSUE) { issueCount } }')).toBe(1);
    // The common indentation of the lines after the first is removed.
    expect(await count('query {\n  search(query: """\n    repo:maintainer/app\n    is:issue\n    """, type: ISSUE) { issueCount }\n}')).toBe(1);
    // A raw tab is a GraphQL source character inside a single-line string.
    expect(await count('query { search(query: "repo:maintainer/app\tis:issue", type: ISSUE) { issueCount } }')).toBe(1);
    // Spaces on a single-line block string are kept, so this names no repository.
    const spaced = await ask('query { repository(owner: "maintainer", name: """  app  """) { name } }');
    expect(spaced.data).toEqual({ repository: null });
    expect(spaced.errors?.[0]?.message).toContain("'maintainer/  app  '");
    // A bad escape is a GraphQL parse error in the answer, not a thrown SyntaxError.
    const bad = await ask('query { search(query: "a \\x b", type: ISSUE) { issueCount } }');
    expect(bad.data).toBeUndefined();
    expect(bad.errors?.[0]?.message).toContain("Parse error");

    // An existing escaped backslash does not make the next raw tab invalid.
    const search = (value: string) => 'query { search(query: "' + value + '", type: ISSUE) { issueCount } }';
    const escapedTab = await ask(search("repo:maintainer/app\\" + "\tis:issue"));
    expect(escapedTab.data).toBeUndefined();
    expect(escapedTab.errors?.[0]?.message).toContain("Parse error");
    const tabAfterEscapedSlash = await ask(search("repo:maintainer/app\\\\\tis:issue"));
    expect(tabAfterEscapedSlash.errors).toBeUndefined();
  });
});
