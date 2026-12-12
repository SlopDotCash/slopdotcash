// spec/backend/blueskyReply.md, "Reply text is one to three hundred graphemes and at most three thousand bytes, with no control or direction characters"; spec/backend/projectFeed.md, "A stranger's post or reply is served only without a moderation label and with text left after cleaning"; spec/backend/wantedItems.md, "Only a current owner adds an item, to a repository the project lists, with a title and a description"

const nothingVisible = /^(?:[\p{M}\s\u00ad\u180e\u200b\u2060\u2800\u3164\uffa0]|\u200c|\u200d|\u115f|\u1160)*$/u;

/** @throws {never} */
export function showsNothing(text: string): boolean {
  return nothingVisible.test(text);
}
