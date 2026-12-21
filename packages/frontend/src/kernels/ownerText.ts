// The trigger lookbehind window is capped at 80 chars so the scan behind a
// bare number stays bounded on long owner text instead of retrying the whole
// sentence at every position.
// spec/frontend/projections.md, "A month that is not Funded says it is unfunded, and an owner's own text adds no amount"
const AMOUNT = String.raw`(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?[kmb]|\d+\.\d+|\.\d+)`;
const CURRENCY_AMOUNT = new RegExp(
  String.raw`[$€£¥]\s*(?:\d|\.\d)` +
    String.raw`|\d[\d,.]*\s*[kmb]?\s*(?:usd[a-z]?|eur|gbp|jpy|aud|cad|chf|cny|nzd|hkd|sgd|krw|inr|brl|mxn|zar|dollars?|bucks|euros?|pounds?|yen)\b` +
    String.raw`|(?<!\b(?:version|range)\s*[:#-]?\s*(?:\d+\s*[-–—]\s*)?)(?<!\d)(?:${AMOUNT}|\d+)\s*[$€£¥]` +
    String.raw`|\b(?:usd[tcgespd]?|eur|gbp|jpy|aud|cad|chf|cny|nzd|hkd|sgd|krw|inr|brl|mxn|zar)(?![a-z])\s*\$?\s*(?:${AMOUNT}|(?<=\b(?:pay|pays|paid|paying|earn|earns|earned|earning|receive|receives|received|get|gets|win|wins|share|shares|reward|rewards|payout|bonus|prize|bounty|salary|grant|funding|funded)\b[^.!?]{0,80})\d+(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])|\d+(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])(?=\s+(?:a|per)\s+\w)|\d+(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])(?=\s+(?:monthly|weekly|daily)\b)|\d+(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])(?=\s+(?:bounty|bounties|reward|rewards|prize|prizes|payout|payouts|bonus|bonuses)\b))` +
    String.raw`|\b(?:dollars?|bucks|euros?|pounds?|yen)\s*\$?\s*(?:${AMOUNT}|(?<=\b(?:pay|pays|paid|paying|earn|earns|earned|earning|receive|receives|received|get|gets|win|wins|share|shares|reward|rewards|payout|bonus|prize|bounty|salary|grant|funding|funded)\b[^.!?]{0,80})\d+(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])|\d+(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])(?=\s+(?:a|per)\s+\w)|\d+(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])(?=\s+(?:monthly|weekly|daily)\b)|\d+(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])(?=\s+(?:bounty|bounties|reward|rewards|prize|prizes|payout|payouts|bonus|bonuses)\b))`,
  "iu",
);

/** @throws {never} */
function statesAmount(sentence: string, symbol: string | undefined): boolean {
  if (CURRENCY_AMOUNT.test(sentence)) return true;
  if (symbol === undefined || !/^[a-z0-9]+$/iu.test(symbol)) return false;
  return new RegExp(
    String.raw`\d[\d,.]*\s*[kmb]?\s*\$?${symbol}\b|(?<=\b(?:pay|pays|paid|paying|earn|earns|earned|earning|receive|receives|received|get|gets|win|wins|share|shares|reward|rewards|payout|bonus|prize|bounty|salary|grant|funding|funded)\b[^.!?]{0,80})(?<![\w$])\$?${symbol}(?:${AMOUNT}|\d+)(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])|(?<![\w$])\$?${symbol}(?:${AMOUNT}|\d+)(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])(?=\s+(?:(?:a|per)\s+\w|monthly|weekly|daily|bounty|bounties|reward|rewards|prize|prizes|payout|payouts|bonus|bonuses)\b)|(?<![\w$])\$?${symbol}\s+(?:${AMOUNT}|(?<=\b(?:pay|pays|paid|paying|earn|earns|earned|earning|receive|receives|received|get|gets|win|wins|share|shares|reward|rewards|payout|bonus|prize|bounty|salary|grant|funding|funded)\b[^.!?]{0,80})\d+(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])|\d+(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])(?=\s+(?:a|per)\s+\w)|\d+(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])(?=\s+(?:monthly|weekly|daily)\b)|\d+(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])(?=\s+(?:bounty|bounties|reward|rewards|prize|prizes|payout|payouts|bonus|bonuses)\b))\b`,
    "iu",
  ).test(sentence);
}

/** @throws {never} */
export function withoutAmounts(text: string, symbol: string | undefined): string {
  const sentences = text.replace(/([.!?])\s+/gu, "$1\n").split(/\n+/u);
  const kept = sentences.filter((sentence) => !statesAmount(sentence, symbol));
  return kept.length === sentences.length ? text : kept.join(" ");
}
