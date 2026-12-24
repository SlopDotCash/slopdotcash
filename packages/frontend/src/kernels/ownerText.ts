// spec/frontend/projections.md, "A month that is not Funded says it is unfunded, and an owner's own text adds no amount"
const AMOUNT = String.raw`(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?[kmb]|\d+\.\d+|\d+,\d{1,2}[kmb]?|\.\d+[kmb]?)`;
const MARKED_AMOUNT = String.raw`(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?[kmb]|\d+\.\d+|\d+,\d{1,2}[kmb]?|\.\d+[kmb]?)(?![a-z0-9])(?!\s+(?:roadmap|ways|steps|compatibility|version|mm|millimetres?|millimeters?|cm|centimetres?|centimeters?)\b)(?!\s*[-–—]\s*\d+(?:\.\d+)?\s+(?:roadmap|ways|steps)\b)(?!\+\s+(?:roadmap|ways|steps)\b)`;
const RATE_AMOUNT = String.raw`\d+(?:\.\d+)?(?:\s*[-–—]\s*\d+(?:\.\d+)?)?(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])`;
const PAREN_AMOUNT = String.raw`(?:${MARKED_AMOUNT}|(?:\d+\.\d+|\d+)(?:(?:\s*-\s*|\s+)(?:thousand|million|billion|trillion))?(?!\d)(?![a-z0-9])(?!\s+(?:mm|millimetres?|millimeters?|cm|centimetres?|centimeters?)\b))\s*\)`;
const CURRENCY_CODES = String.raw`(?:usd[tcgespdy]?|eur|gbp|jpy|aud|cad|chf|cny|nzd|hkd|sgd|krw|inr|brl|mxn|zar|pln|sek|nok|dkk|czk|huf|ron|bgn|ils|aed|sar|qar|kwd|bhd|omr|jod|egp|ngn|kes|ghs|tnd|dzd|pkr|bdt|lkr|npr|mmk|khr|vnd|idr|myr|thb|php|twd|ars|clp|cop|uyu|pyg|dop|gtq|hnl|nio|crc|pab|jmd|ttd|bbd|bsd|bzd|xcd|awg|ang|srd|gyd|rub|uah|byn|kzt|uzs|gel|amd|azn|mdl|rsd|mkd|isk|hrk|try|pen|bob|cup|mop|mad|all|top)`;
const CURRENCY_AMOUNT = new RegExp(
  String.raw`[$€£¥₹₩]\s*(?:\d|\.\d)` +
    String.raw`|\d[\d,.]*\s*[kmb]?\+?(?:(?:\s*-\s*|\s+)(?:thousand|million|billion|trillion))?(?:\s*-\s*|\s*)(?:(?:${CURRENCY_CODES}|dollars?|bucks|euros?|pounds?|yen)\b|us\$(?![a-z0-9]))` +
    String.raw`|(?<!\b(?:version|range)\s*[:#-]?\s*(?:\d+\s*[-–—]\s*)?)(?<!\d)(?:${AMOUNT}|\d+)(?:(?:\s*-\s*|\s+)(?:thousand|million|billion|trillion))?\s*[$€£¥₹₩]` +
    String.raw`|\b${CURRENCY_CODES}(?![a-z])\s*\(\s*(?:${PAREN_AMOUNT})|\b${CURRENCY_CODES}(?![a-z])(?:\s*[-:]\s*|\s*\$?\s*)(?:${MARKED_AMOUNT}|(?<=\b(?:pay|pays|paid|paying|earn|earns|earned|earning|receive|receives|received|get|gets|win|wins|share|shares|reward|rewards|payout|bonus|prize|bounty|salary|grant|funding|funded|cost|costs|costing|price|priced|budget|fee|fees|charge|charges|spend|spends|spent|worth|total)\b[^.!?]{0,80})(?:\d+\.\d+|\d+)(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])|${RATE_AMOUNT}\+?(?=\s+(?:a|per)\s+\w)|${RATE_AMOUNT}\+?(?=\s+(?:monthly|weekly|daily)\b)|${RATE_AMOUNT}\+?(?=\s+(?:bounty|bounties|reward|rewards|prize|prizes|payout|payouts|bonus|bonuses)\b)|(?:\d+\.\d+|\d+)(?:\s*[-–—]\s*(?:\d+\.\d+|\d+))?(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])(?=\s*[.!?]*\s*$)|(?!(?:19|20|21)\d\d(?!\d))\d+(?:\s*[-–—]\s*\d+)?\+?(?!\d)(?![.,]\d)(?!\s*\/\s*\d)(?![a-z0-9])(?!\s+(?:roadmap|ways|steps|mm|millimetres?|millimeters?|cm|centimetres?|centimeters?)\b)(?!\s*[-–—]\s*\d+\+?\s+(?:roadmap|ways|steps)\b)(?!\+\s+(?:roadmap|ways|steps)\b))` +
    String.raw`|\b(?:dollars?|bucks|euros?|pounds?|yen)\s*\(\s*(?:${PAREN_AMOUNT})|\b(?:dollars?|bucks|euros?|pounds?|yen)(?:\s*[-:]\s*|\s*\$?\s*)(?:${MARKED_AMOUNT}|(?<=\b(?:pay|pays|paid|paying|earn|earns|earned|earning|receive|receives|received|get|gets|win|wins|share|shares|reward|rewards|payout|bonus|prize|bounty|salary|grant|funding|funded|cost|costs|costing|price|priced|budget|fee|fees|charge|charges|spend|spends|spent|worth|total)\b[^.!?]{0,80})(?:\d+\.\d+|\d+)(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])|${RATE_AMOUNT}\+?(?=\s+(?:a|per)\s+\w)|${RATE_AMOUNT}\+?(?=\s+(?:monthly|weekly|daily)\b)|${RATE_AMOUNT}\+?(?=\s+(?:bounty|bounties|reward|rewards|prize|prizes|payout|payouts|bonus|bonuses)\b)|(?:\d+\.\d+|\d+)(?:\s*[-–—]\s*(?:\d+\.\d+|\d+))?(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])(?=\s*[.!?]*\s*$)|(?!(?:19|20|21)\d\d(?!\d))\d+(?:\s*[-–—]\s*\d+)?\+?(?!\d)(?![.,]\d)(?!\s*\/\s*\d)(?![a-z0-9])(?!\s+(?:roadmap|ways|steps|mm|millimetres?|millimeters?|cm|centimetres?|centimeters?)\b)(?!\s*[-–—]\s*\d+\+?\s+(?:roadmap|ways|steps)\b)(?!\+\s+(?:roadmap|ways|steps)\b))`,
  "iu",
);

/** @throws {never} */
function statesAmount(sentence: string, symbol: string | undefined): boolean {
  if (CURRENCY_AMOUNT.test(sentence)) return true;
  if (symbol === undefined || !/^[a-z0-9]+$/iu.test(symbol)) return false;
  return new RegExp(
    String.raw`\d[\d,.]*\s*[kmb]?\+?(?:(?:\s*-\s*|\s+)(?:thousand|million|billion|trillion))?(?:\s*-\s*|\s*)\$?${symbol}\b|(?<=\b(?:pay|pays|paid|paying|earn|earns|earned|earning|receive|receives|received|get|gets|win|wins|share|shares|reward|rewards|payout|bonus|prize|bounty|salary|grant|funding|funded|cost|costs|costing|price|priced|budget|fee|fees|charge|charges|spend|spends|spent|worth|total)\b[^.!?]{0,80})(?<![\w$])\$?${symbol}(?:${AMOUNT}|\d+)(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])|(?<![\w$])\$?${symbol}(?:${AMOUNT}|\d+)(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])\+?(?=\s+(?:(?:a|per)\s+\w|monthly|weekly|daily|bounty|bounties|reward|rewards|prize|prizes|payout|payouts|bonus|bonuses)\b)|(?<![\w$])\$?${symbol}\s*\(\s*(?:${PAREN_AMOUNT})|(?<![\w$])\$?${symbol}(?:\s+|\s*[-:]\s*)(?:${MARKED_AMOUNT}|(?<=\b(?:pay|pays|paid|paying|earn|earns|earned|earning|receive|receives|received|get|gets|win|wins|share|shares|reward|rewards|payout|bonus|prize|bounty|salary|grant|funding|funded|cost|costs|costing|price|priced|budget|fee|fees|charge|charges|spend|spends|spent|worth|total)\b[^.!?]{0,80})(?:\d+\.\d+|\d+)(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])|${RATE_AMOUNT}\+?(?=\s+(?:a|per)\s+\w)|${RATE_AMOUNT}\+?(?=\s+(?:monthly|weekly|daily)\b)|${RATE_AMOUNT}\+?(?=\s+(?:bounty|bounties|reward|rewards|prize|prizes|payout|payouts|bonus|bonuses)\b)|(?:\d+\.\d+|\d+)(?:\s*[-–—]\s*(?:\d+\.\d+|\d+))?(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])(?=\s*[.!?]*\s*$)|(?!(?:19|20|21)\d\d(?!\d))\d+(?:\s*[-–—]\s*\d+)?\+?(?!\d)(?![.,]\d)(?!\s*\/\s*\d)(?![a-z0-9])(?!\s+(?:roadmap|ways|steps|mm|millimetres?|millimeters?|cm|centimetres?|centimeters?)\b)(?!\s*[-–—]\s*\d+\+?\s+(?:roadmap|ways|steps)\b)(?!\+\s+(?:roadmap|ways|steps)\b))(?![a-z0-9])`,
    "iu",
  ).test(sentence);
}

/** @throws {never} */
export function withoutAmounts(text: string, symbol: string | undefined): string {
  const sentences = text.replace(/([.!?])\s+/gu, "$1\n").split(/\n+/u);
  const kept = sentences.filter((sentence) => !statesAmount(sentence, symbol));
  return kept.length === sentences.length ? text : kept.join(" ");
}
