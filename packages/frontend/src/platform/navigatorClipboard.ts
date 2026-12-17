// spec/ui/copy.md, "Copying starts from ready and reports the browser's answer"

/** @throws {Error} */
export async function writeClipboard(text: string): Promise<void> {
  const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard;
  if (clipboard === undefined) throw new Error("Clipboard is unavailable.");
  await clipboard.writeText(text);
}
