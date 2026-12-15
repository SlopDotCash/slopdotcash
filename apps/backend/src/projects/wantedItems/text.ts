// spec/backend/wantedItems.md, "Only a current owner adds an item, to a repository the project lists, with a title and a description"
import { showsNothing } from "../../client/visibleText.ts";

export function characterCount(text: string): number {
  return showsNothing(text) ? 0 : [...text].length;
}
