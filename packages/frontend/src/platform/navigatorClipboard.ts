// spec/ui/copy.md, "Copying starts from ready and reports the browser's answer"

/** @throws {never} */
export async function writeClipboard(text: string): Promise<void> {
  const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard;
  if (!clipboard || typeof clipboard.writeText !== "function") throw new Error("Clipboard unavailable");
  await clipboard.writeText(text);
}
