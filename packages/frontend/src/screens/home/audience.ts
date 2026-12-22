// spec/frontend/presentation.md, "Home offers a Contributor / Maintainer switch whose journey sets the heading, the prompt and every agent's skill address together"
import { audienceOf, audienceQuery, type HomeAudience } from "../../../gen/frontend__presentation.ts";

export const audienceParameter = "audience";

export const journeys: ReadonlyArray<HomeAudience> = ["Contributor", "Maintainer"];

const recordedWord = (value: string) => value.trim().toLowerCase();

/** @throws {never} */
export function journeyOf(address: URL): HomeAudience {
  const recorded = address.searchParams.getAll(audienceParameter).map(recordedWord).find((value) => value !== "") ?? "";
  return audienceOf(recorded);
}

/** @throws {never} */
export function journeyAddress(address: URL, journey: HomeAudience): URL {
  const next = new URL(address);
  const recorded: HomeAudience = recordedWord(journey) === "maintainer" ? "Maintainer" : "Contributor";
  const query = audienceQuery(recorded);
  if (query === "") next.searchParams.delete(audienceParameter);
  else next.searchParams.set(audienceParameter, query);
  return next;
}
