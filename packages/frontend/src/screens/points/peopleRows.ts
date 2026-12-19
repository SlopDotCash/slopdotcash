// spec/backend/accounts.md, "Public reads show only public open members and never publish anything"; spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"; spec/points/profiles.md, "A missing issue history is recorded as a coverage gap, never as zero"
import type { Person } from "@repo/backend/client";
import { type ProfileIndex, profileCounts } from "@repo/points/client";
import type { RegistryProject } from "../../reads/registry.vibe";

export interface ListedPerson {
  readonly id: string;
  readonly login: string;
  readonly merged: number | null;
  readonly member?: Person;
}

export const peoplePageSize = 24;

/** @throws {never} */
function objectOf(value: unknown): Readonly<Record<string, unknown>> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Readonly<Record<string, unknown>>) : undefined;
}

/** @throws {never} */
export function stewardsOf(projects: ReadonlyArray<RegistryProject>): ReadonlyMap<string, ReadonlyArray<string>> {
  const stewards = new Map<string, string[]>();
  for (const project of projects) {
    const verified = objectOf(project.authority)?.state === "verified";
    const rawNodeId = objectOf(objectOf(objectOf(project.steward)?.github))?.nodeId;
    const nodeId = typeof rawNodeId === "string" ? rawNodeId.trim() : "";
    const name = typeof project.name === "string" ? project.name.trim() : "";
    if (!verified || nodeId === "" || name === "") continue;
    const known = stewards.get(nodeId) ?? [];
    if (!known.includes(name)) stewards.set(nodeId, [...known, name]);
  }
  return stewards;
}

/** @throws {never} */
export function listedPeople(census: ProfileIndex | undefined, members: ReadonlyArray<Person> | undefined): ReadonlyArray<ListedPerson> {
  const byId = new Map<string, ListedPerson>();
  for (const person of census?.people ?? []) {
    const id = person.id.trim();
    if (id === "") continue;
    const merged = profileCounts(person).merged;
    byId.set(id, { id, login: person.login.trim(), merged: Number.isSafeInteger(merged) && merged >= 0 ? merged : null });
  }
  for (const member of members ?? []) {
    const id = member.actor.id.trim();
    if (id === "") continue;
    const known = byId.get(id);
    const login = known?.login !== undefined && known.login !== "" ? known.login : member.actor.login.trim();
    byId.set(id, { id, login, merged: known?.merged ?? null, member });
  }
  return [...byId.values()]
    .filter((person) => person.login !== "")
    .sort((left, right) => left.login.toLowerCase().localeCompare(right.login.toLowerCase()) || left.id.localeCompare(right.id));
}

