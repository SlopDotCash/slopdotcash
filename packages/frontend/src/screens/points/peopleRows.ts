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
    const nodeId = objectOf(objectOf(objectOf(project.steward)?.github))?.nodeId;
    if (!verified || typeof nodeId !== "string" || typeof project.name !== "string") continue;
    stewards.set(nodeId, [...(stewards.get(nodeId) ?? []), project.name]);
  }
  return stewards;
}

/** @throws {never} */
export function listedPeople(census: ProfileIndex | undefined, members: ReadonlyArray<Person> | undefined): ReadonlyArray<ListedPerson> {
  const byId = new Map<string, ListedPerson>();
  for (const person of census?.people ?? []) {
    const id = person.id.trim();
    if (id === "") continue;
    byId.set(id, { id, login: person.login.trim() || "unknown", merged: profileCounts(person).merged });
  }
  for (const member of members ?? []) {
    const id = member.actor.id.trim();
    if (id === "") continue;
    const known = byId.get(id);
    byId.set(id, { id, login: known?.login ?? (member.actor.login.trim() || "unknown"), merged: known?.merged ?? null, member });
  }
  return [...byId.values()].sort((left, right) => left.login.localeCompare(right.login) || left.id.localeCompare(right.id));
}

