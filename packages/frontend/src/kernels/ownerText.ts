// spec/frontend/projections.md, "A month that is not Funded says it is unfunded, and an owner's own text adds no amount"
const CURRENCY_AMOUNT = /[$€£¥]\s*\d|\d[\d,.]*\s*[kmb]?\s*(?:usd[a-z]?|dollars?|bucks)\b|\b(?:usd[a-z]?|dollars?|bucks)(?![a-z])\s*[:#]?\s*\d/iu;

/** @throws {never} */
function statesAmount(sentence: string, symbol: string | undefined): boolean {
  if (CURRENCY_AMOUNT.test(sentence)) return true;
  if (symbol === undefined || !/^[a-z0-9]+$/iu.test(symbol)) return false;
  return new RegExp(String.raw`\d[\d,.]*\s*[kmb]?\s*\$?${symbol}\b|\b\$?${symbol}(?![a-z0-9])\s*[:#]?\s*\d`, "iu").test(sentence);
}

/** @throws {never} */
export function withoutAmounts(text: string, symbol: string | undefined): string {
  const sentences = text.replace(/([.!?])\s+/gu, "$1\n").split(/\n+/u);
  const kept = sentences.filter((sentence) => !statesAmount(sentence, symbol));
  return kept.length === sentences.length ? text : kept.join(" ");
}
