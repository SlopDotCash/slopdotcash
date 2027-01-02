// spec/backend/blueskyReply.md, "Reply text is one to three hundred graphemes and at most three thousand bytes, with no control or direction characters"; spec/backend/projectFeed.md, "A stranger's post or reply is served only without a moderation label and with text left after cleaning"

const nothingVisible = /^(?:[\p{M}\s\u2800\u3164\uffa0]|\u200b|\u200c|\u200d|[\u2060-\u2064]|\u115f|\u1160)*$/u;

/** @throws {never} */
export function showsNothing(text: string): boolean {
  return nothingVisible.test(text);
}
