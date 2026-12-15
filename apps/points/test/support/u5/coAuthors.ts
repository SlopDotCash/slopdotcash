// spec/points/authorship.md, "Recipient line weights sum additions plus deletions over claimed commit paths"
import type { Fetcher } from "@repo/platform/bindings";
import { type Seeded, day, fetcherOf, repository, seeded, start } from "./github.ts";

interface CommitNode { readonly id: string; readonly authors: { readonly nodes: ReadonlyArray<unknown> } }

export interface CoAuthored {
  readonly world: Seeded;
  readonly pair: string;
  readonly plain: string;
  readonly pull: string;
  readonly fetcher: Fetcher;
  readonly asked: string[];
}

/** @throws {Error} */
export function coAuthored(gone: boolean): CoAuthored {
  const world = seeded();
  const { fake } = world;
  const pair = fake.world.addCommit(repository, { branch: "pair", parents: [world.commits.linus], author: "linus", message: "Pair up\n\nCo-Authored-By: Grace <102+grace@users.noreply.github.com>", files: { "src/pair.ts": "one\n" } });
  const plain = fake.world.addCommit(repository, { branch: "pair", parents: [pair], author: "linus", message: "Alone", files: { "src/plain.ts": "two\n" } });
  const number = fake.world.addPull({ repo: repository, author: "linus", title: "Paired up", mergedAt: new Date(start - day).toISOString(), commits: [pair, plain], headSha: plain, headRef: "pair", files: [{ path: "src/pair.ts", additions: 1, deletions: 0, status: "added" }] });
  const inner = fetcherOf(world);
  const asked: string[] = [];
  const person = (login: string, id: string, type = "User") => ({ __typename: type, id, login, avatarUrl: `https://avatars.example/${login}`, url: `https://github.com/${login}` });
  const extra = [null, { user: null }, { user: person("grace", "U_grace") }, { user: person("helper[bot]", "U_helper") }];
  return {
    world,
    pair,
    plain,
    pull: fake.world.pull(repository, number).nodeId,
    asked,
    fetcher: {
      fetch: async (request) => {
        const sent = request.method === "POST" && request.url.endsWith("/graphql") ? ((await request.clone().json()) as { readonly query: string; readonly variables?: { readonly ids?: ReadonlyArray<string> } }) : undefined;
        const response = await inner.fetch(request);
        if (sent?.query.includes("LeaderboardCommitAuthors") !== true) return response;
        const ids = sent.variables?.ids ?? [];
        asked.push(...ids);
        const payload = (await response.json()) as { readonly data: { readonly nodes: ReadonlyArray<CommitNode> } & Readonly<Record<string, unknown>> };
        if (gone) return Response.json({ data: { ...payload.data, nodes: ids.map(() => null) }, errors: ids.map((_, index) => ({ type: "NOT_FOUND", path: ["nodes", index], message: "Could not resolve to a node" })) });
        return Response.json({ data: { ...payload.data, nodes: payload.data.nodes.map((node) => ({ ...node, authors: { nodes: [...node.authors.nodes, ...extra] } })) } });
      },
    },
  };
}

/** @throws {Error} */
export function coAuthoredBeyondFirstPage(): CoAuthored {
  const world = seeded();
  const { fake } = world;
  const commits: string[] = [];
  let parent = world.commits.linus;
  for (let index = 0; index < 101; index += 1) {
    parent = fake.world.addCommit(repository, {
      branch: "long-pair",
      parents: [parent],
      author: "linus",
      message: index === 100 ? "Pair up late\n\nCo-Authored-By: Grace <102+grace@users.noreply.github.com>" : `Step ${index}`,
      files: { [`long/${index}.ts`]: `${index}\n` },
    });
    commits.push(parent);
  }
  const number = fake.world.addPull({ repo: repository, author: "linus", title: "Paired up late", mergedAt: new Date(start - day).toISOString(), commits, headSha: parent, headRef: "long-pair", files: [{ path: "long/100.ts", additions: 1, deletions: 0, status: "added" }] });
  const inner = fetcherOf(world);
  const asked: string[] = [];
  const person = (login: string, id: string, type = "User") => ({ __typename: type, id, login, avatarUrl: `https://avatars.example/${login}`, url: `https://github.com/${login}` });
  const extra = [null, { user: null }, { user: person("grace", "U_grace") }, { user: person("helper[bot]", "U_helper") }];
  return {
    world,
    pair: parent,
    plain: commits[0] ?? "",
    pull: fake.world.pull(repository, number).nodeId,
    asked,
    fetcher: {
      fetch: async (request) => {
        const sent = request.method === "POST" && request.url.endsWith("/graphql") ? ((await request.clone().json()) as { readonly query: string; readonly variables?: { readonly ids?: ReadonlyArray<string> } }) : undefined;
        const response = await inner.fetch(request);
        if (sent?.query.includes("LeaderboardCommitAuthors") !== true) return response;
        const ids = sent.variables?.ids ?? [];
        asked.push(...ids);
        const payload = (await response.json()) as { readonly data: { readonly nodes: ReadonlyArray<CommitNode> } & Readonly<Record<string, unknown>> };
        return Response.json({ data: { ...payload.data, nodes: payload.data.nodes.map((node) => ({ ...node, authors: { nodes: [...node.authors.nodes, ...extra] } })) } });
      },
    },
  };
}

/** @throws {never} */
export function queryCost(document: string, batch: number): number {
  const fragments = new Map<string, string>();
  const bodyAt = (open: number) => {
    let depth = 0;
    for (let index = open; index < document.length; index += 1) {
      if (document[index] === "{") depth += 1;
      if (document[index] === "}" && --depth === 0) return document.slice(open + 1, index);
    }
    return "";
  };
  for (const match of document.matchAll(/fragment (\w+) on \w+ \{/gu)) fragments.set(match[1] ?? "", bodyAt(match.index + match[0].length - 1));
  const requests = (text: string, parents: number): number => {
    let total = 0;
    const stack = [parents];
    for (const token of text.matchAll(/\.\.\.(\w+)(?!\s+\w)|\(([^()]*)\)|[{}]/gu)) {
      const current = stack[stack.length - 1] ?? parents;
      const fragment = fragments.get(token[1] ?? "");
      if (fragment !== undefined) total += requests(fragment, current);
      else if (token[2] !== undefined) {
        const size = /(?:first|last):\s*(\$?\w+)/u.exec(token[2])?.[1];
        const items = size !== undefined ? (size.startsWith("$") ? batch : Number(size)) : /\bids:/u.test(token[2]) ? batch : undefined;
        if (items === undefined) continue;
        if (size !== undefined) total += current;
        stack.push(-(current * items));
      } else if (token[0] === "{") {
        const sized = current < 0;
        if (sized) stack.pop();
        stack.push(Math.abs(current));
      } else if (token[0] === "}") stack.pop();
    }
    return total;
  };
  const open = document.indexOf("{", document.search(/query \w+/u));
  return Math.max(1, Math.round(requests(bodyAt(open), 1) / 100));
}
