// spec/backend/mergeActivity.md, "Wanted issues are read with the activity and their label is created once"
/** @throws {never} */
export function titleCutToCharacters(title: string, characters: number): string {
  return [...title].slice(0, characters).join("");
}
