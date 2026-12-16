// spec/points/census.md, "A verify run compares a delta with a full read at the same cutoff and publishes the full read"
type Json = Record<string, unknown>;

function isRecord(value: unknown): value is Json {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function whole(value: unknown, parts: ReadonlyArray<unknown>): unknown {
  if (Array.isArray(value)) return value.map((item) => whole(item, parts));
  if (!isRecord(value)) return value;
  const keys = Object.keys(value);
  if (keys.length === 1 && typeof value["$part"] === "number") return whole(parts[value["$part"]], parts);
  if (keys.length === 1 && Array.isArray(value["$parts"])) return value["$parts"].flatMap((number: number) => whole(parts[number], parts));
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, whole(item, parts)]));
}

function collectionOf(base: Json): Json {
  const collection = whole(base["collection"], Array.isArray(base["parts"]) ? base["parts"] : []);
  return isRecord(collection) ? collection : {};
}

/** @throws {never} */
export function retimed(base: Json, lastFullAt: string): Json {
  return { ...base, lastFullAt };
}

function names(item: unknown, id: string): boolean {
  if (item === id) return true;
  if (Array.isArray(item)) return item[0] === id;
  if (!isRecord(item)) return false;
  if (item["id"] === id) return true;
  const outcome = item["outcome"];
  return isRecord(outcome) && outcome["id"] === id;
}

function without(value: unknown, id: string): unknown {
  if (Array.isArray(value)) return value.filter((item) => !names(item, id)).map((item) => without(item, id));
  if (!isRecord(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, without(item, id)]));
}

/** @throws {never} */
export function pruned(base: Json, id: string): Json {
  const collection = collectionOf(base);
  return { ...base, parts: [], collection: { ...collection, work: without(collection["work"], id) } };
}

function emptyMerge(node: unknown): unknown {
  if (!isRecord(node)) return node;
  const head = node["headRefOid"];
  const tree = { oid: "c".repeat(40) };
  return { ...node, mergeCommit: { oid: "a".repeat(40), tree, parents: { totalCount: 2, nodes: [{ oid: "b".repeat(40), tree }, { oid: head, tree: { oid: "d".repeat(40) } }] } } };
}

/** @throws {never} */
export function saved(base: Json, id: string): Json {
  const collection = collectionOf(base);
  const implementation = isRecord(collection["implementation"]) ? collection["implementation"] : {};
  const nodes = isRecord(implementation["acceptanceNodes"]) ? implementation["acceptanceNodes"] : {};
  const entries = Array.isArray(nodes["$map"]) ? nodes["$map"] : [];
  const tampered = entries.map((entry: unknown) => (Array.isArray(entry) && entry[0] === id ? [id, emptyMerge(entry[1])] : entry));
  return { ...base, parts: [], collection: { ...collection, implementation: { ...implementation, acceptanceNodes: { $map: tampered } } } };
}
