// spec/ui/copy.md, "Copying starts from ready and reports the browser's answer"

/** @throws {Error} */
export async function writeClipboard(text: string): Promise<void> {
  if (typeof navigator === "undefined" || navigator.clipboard === undefined) throw new Error("Clipboard is unavailable.");
  await navigator.clipboard.writeText(text);
}
