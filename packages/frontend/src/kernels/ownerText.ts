// spec/frontend/projections.md, "A month that is not Funded says it is unfunded, and an owner's own text adds no amount"
const CURRENCY_AMOUNT = /[$€£¥]\s*\d|\d[\d,.]*\s*[kmb]?\s*(?:usd[a-z]?|dollars?|bucks)\b|(?:usd[a-z]?|dollars?|bucks)\s*\d/iu;

/** @throws {never} */
function statesAmount(sentence: string, symbol: string | undefined): boolean {
  if (CURRENCY_AMOUNT.test(sentence)) return true;
  const recorded = symbol?.trim().replace(/^\$/u, "");
  if (recorded === undefined || !/^[a-z0-9]+$/iu.test(recorded)) return false;
  return new RegExp(String.raw`\d[\d,.]*\s*[kmb]?\s*\$?${recorded}\b|\$?${recorded}\s*\d`, "iu").test(sentence);
}

/** @throws {never} */
export function withoutAmounts(text: string, symbol: string | undefined): string {
  const sentences = text.replace(/([.!?])\s+/gu, "$1\n").split(/\n+/u);
  const kept = sentences.filter((sentence) => sentence.trim() !== "" && !statesAmount(sentence, symbol));
  return kept.length === sentences.length ? text : kept.map((sentence) => sentence.trim()).join(" ");
}
