// spec/points/localGitObjects.md, "A Git tree or commit read is answered from a local clone only when the answer is certain to equal GitHub's"
import { createHash } from "node:crypto";

export interface VerifiedCommit {
  readonly sha: string;
  readonly tree: string;
  readonly parents: readonly string[];
}

const sha = /^[a-f0-9]{40}$/u;
function exact(holds: unknown): asserts holds {
  if (!holds) throw new Error("Archived native commit bytes do not match the exact requested object.");
}

export function archiveCommitBatch(data: Uint8Array, requested: readonly string[]): readonly VerifiedCommit[] {
  exact(new Set(requested).size === requested.length);
  const result: VerifiedCommit[] = [];
  const buffer = Buffer.from(data);
  let cursor = 0;
  for (const id of requested) {
    const end = buffer.indexOf(10,cursor);
    const line = buffer.toString("ascii",cursor,end);
    const [found, type, bytes, ...rest] = line.split(" ");
    const size = Number(bytes);
    exact(end > cursor && found === id && sha.test(id) && type === "commit" && /^[1-9]\d*$/u.test(bytes ?? "") &&
      Number.isSafeInteger(size) && size <= 1024 * 1024 && rest.length === 0);
    const finish = end + 1 + size;
    exact(finish < buffer.length && buffer[finish] === 10);
    const body = buffer.subarray(end + 1, finish);
    exact(createHash("sha1").update("commit " + size + "\0").update(body).digest("hex") === id);
    const stop = body.indexOf("\n\n");
    exact(stop > 0);
    const [first, ...fields] = body.toString("ascii",0,stop).split("\n");
    const tree = first?.slice(5) ?? "";
    const parents = fields.filter((value) => value.startsWith("parent ")).map((value) => value.slice(7));
    exact(first?.startsWith("tree ") && sha.test(tree) && parents.every((parent) => sha.test(parent)));
    result.push({ sha:id, tree, parents });
    cursor = finish + 1;
  }
  exact(cursor === buffer.length);
  return result;
}
