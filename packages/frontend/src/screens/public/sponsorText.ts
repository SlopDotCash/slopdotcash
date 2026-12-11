// spec/backend/sponsorProgrammes.md, "Story: Set up and fund a sponsor programme under recorded rules"
export function capCharacters(text: string, maxCharacters: number): string {
  const characters = [...text];
  return characters.length <= maxCharacters ? text : characters.slice(0, maxCharacters).join("");
}
