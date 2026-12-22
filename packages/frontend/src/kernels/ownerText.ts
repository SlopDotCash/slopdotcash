// The trigger lookbehind window is capped at 80 chars so the scan behind a
// bare number stays bounded on long owner text instead of retrying the whole
// sentence at every position.
// spec/frontend/projections.md, "A month that is not Funded says it is unfunded, and an owner's own text adds no amount"
const AMOUNT = String.raw`(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?[kmb]|\d+\.\d+|\.\d+)`;
// A plain decimal after a currency code or word is version-shaped ("CAD 2.0
// compatibility"), so it only states an amount with payment context around
// it; comma, k/m/b and leading-dot amounts are unambiguous on their own. A
// rate may be a range ("USDT 500-700 per merged fix"), so both endpoints are
// parsed before the a/per/monthly/bounty check that follows them.
const MARKED_AMOUNT = String.raw`(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?[kmb]|\.\d+)`;
const RATE_AMOUNT = String.raw`\d+(?:\.\d+)?(?:\s*[-–—]\s*\d+(?:\.\d+)?)?(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])`;
const CURRENCY_AMOUNT = new RegExp(
  String.raw`[$€£¥]\s*(?:\d|\.\d)` +
    String.raw`|\d[\d,.]*\s*[kmb]?\s*(?:usd[a-z]?|eur|gbp|jpy|aud|cad|chf|cny|nzd|hkd|sgd|krw|inr|brl|mxn|zar|dollars?|bucks|euros?|pounds?|yen)\b` +
    String.raw`|(?<!\b(?:version|range)\s*[:#-]?\s*(?:\d+\s*[-–—]\s*)?)(?<!\d)(?:${AMOUNT}|\d+)\s*[$€£¥]` +
    String.raw`|\b(?:usd[tcgespd]?|eur|gbp|jpy|aud|cad|chf|cny|nzd|hkd|sgd|krw|inr|brl|mxn|zar)(?![a-z])\s*\$?\s*(?:${MARKED_AMOUNT}|(?<=\b(?:pay|pays|paid|paying|earn|earns|earned|earning|receive|receives|received|get|gets|win|wins|share|shares|reward|rewards|payout|bonus|prize|bounty|salary|grant|funding|funded)\b[^.!?]{0,80})(?:\d+\.\d+|\d+)(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])|${RATE_AMOUNT}(?=\s+(?:a|per)\s+\w)|${RATE_AMOUNT}(?=\s+(?:monthly|weekly|daily)\b)|${RATE_AMOUNT}(?=\s+(?:bounty|bounties|reward|rewards|prize|prizes|payout|payouts|bonus|bonuses)\b))` +
    String.raw`|\b(?:dollars?|bucks|euros?|pounds?|yen)\s*\$?\s*(?:${MARKED_AMOUNT}|(?<=\b(?:pay|pays|paid|paying|earn|earns|earned|earning|receive|receives|received|get|gets|win|wins|share|shares|reward|rewards|payout|bonus|prize|bounty|salary|grant|funding|funded)\b[^.!?]{0,80})(?:\d+\.\d+|\d+)(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])|${RATE_AMOUNT}(?=\s+(?:a|per)\s+\w)|${RATE_AMOUNT}(?=\s+(?:monthly|weekly|daily)\b)|${RATE_AMOUNT}(?=\s+(?:bounty|bounties|reward|rewards|prize|prizes|payout|payouts|bonus|bonuses)\b))`,
  "iu",
);

/** @throws {never} */
function statesAmount(sentence: string, symbol: string | undefined): boolean {
  if (CURRENCY_AMOUNT.test(sentence)) return true;
  if (symbol === undefined || !/^[a-z0-9]+$/iu.test(symbol)) return false;
  return new RegExp(
    String.raw`\d[\d,.]*\s*[kmb]?\s*\$?${symbol}\b|(?<=\b(?:pay|pays|paid|paying|earn|earns|earned|earning|receive|receives|received|get|gets|win|wins|share|shares|reward|rewards|payout|bonus|prize|bounty|salary|grant|funding|funded)\b[^.!?]{0,80})(?<![\w$])\$?${symbol}(?:${AMOUNT}|\d+)(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])|(?<![\w$])\$?${symbol}(?:${AMOUNT}|\d+)(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])(?=\s+(?:(?:a|per)\s+\w|monthly|weekly|daily|bounty|bounties|reward|rewards|prize|prizes|payout|payouts|bonus|bonuses)\b)|(?<![\w$])\$?${symbol}\s+(?:${MARKED_AMOUNT}|(?<=\b(?:pay|pays|paid|paying|earn|earns|earned|earning|receive|receives|received|get|gets|win|wins|share|shares|reward|rewards|payout|bonus|prize|bounty|salary|grant|funding|funded)\b[^.!?]{0,80})(?:\d+\.\d+|\d+)(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])|${RATE_AMOUNT}(?=\s+(?:a|per)\s+\w)|${RATE_AMOUNT}(?=\s+(?:monthly|weekly|daily)\b)|${RATE_AMOUNT}(?=\s+(?:bounty|bounties|reward|rewards|prize|prizes|payout|payouts|bonus|bonuses)\b))\b`,
    "iu",
  ).test(sentence);
}

/** @throws {never} */
export function withoutAmounts(text: string, symbol: string | undefined): string {
  const sentences = text.replace(/([.!?])\s+/gu, "$1\n").split(/\n+/u);
  const kept = sentences.filter((sentence) => !statesAmount(sentence, symbol));
  return kept.length === sentences.length ? text : kept.join(" ");
}
