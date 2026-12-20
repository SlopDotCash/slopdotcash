// spec/frontend/presentation.md, "Home offers a Contributor / Maintainer switch whose journey sets the heading, the prompt and every agent's skill address together"
import { audienceOf, audienceQuery, type HomeAudience } from "../../../gen/frontend__presentation.ts";

export const audienceParameter = "audience";

export const journeys: ReadonlyArray<HomeAudience> = ["Contributor", "Maintainer"];

const recordedAudience = (address: URL): string => {
  for (const [key, value] of address.searchParams) {
    if (key.trim().toLowerCase() === audienceParameter) return value.trim().toLowerCase();
  }
  return "";
};

/** @throws {never} */
export function journeyOf(address: URL): HomeAudience {
  return audienceOf(recordedAudience(address));
}

/** @throws {never} */
export function journeyAddress(address: URL, journey: HomeAudience): URL {
  const next = new URL(address);
  const query = audienceQuery(journey);
  for (const key of [...next.searchParams.keys()]) {
    if (key.trim().toLowerCase() === audienceParameter) next.searchParams.delete(key);
  }
  if (query !== "") next.searchParams.set(audienceParameter, query);
  return next;
}
