// spec/backend/wantedItems.md, "Only a current owner adds an item, to a repository the project lists, with a title and a description"
import { showsNothing } from "../../client/visibleText.ts";

export function characterCount(text: string): number {
  return [...text].length;
}

export function showsSomething(text: string): boolean {
  return !showsNothing(text);
}
