// spec/frontend/projections.md, "A month that is not Funded says it is unfunded, and an owner's own text adds no amount"
const AMOUNT = String.raw`(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?[kmb]|\d+\.\d+|\d+,\d{1,2}[kmb]?|\.\d+[kmb]?)`;
const MARKED_AMOUNT = String.raw`(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?[kmb]|\d+\.\d+|\d+,\d{1,2}[kmb]?|\.\d+[kmb]?)(?![a-z0-9])(?!\s+(?:roadmap|ways|steps|compatibility|version|mm|millimetres?|millimeters?|cm|centimetres?|centimeters?)\b)(?!\s*[-–—]\s*\d+(?:\.\d+)?\s+(?:roadmap|ways|steps)\b)(?!\+\s+(?:roadmap|ways|steps)\b)`;
const RATE_AMOUNT = String.raw`\d+(?:\.\d+)?(?:\s*[-–—]\s*\d+(?:\.\d+)?)?(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])`;
const PAREN_AMOUNT = String.raw`(?:${MARKED_AMOUNT}|(?:\d+\.\d+|\d+)(?:(?:\s*-\s*|\s+)(?:thousand|million|billion|trillion))?(?!\d)(?![a-z0-9])(?!\s+(?:mm|millimetres?|millimeters?|cm|centimetres?|centimeters?)\b))\s*\)`;
const CURRENCY_CODES = String.raw`(?:usd[tcgespdy]?|eur|gbp|jpy|aud|chf|cny|nzd|hkd|sgd|krw|inr|brl|mxn|zar|pln|sek|nok|dkk|czk|huf|bgn|ils|aed|sar|qar|kwd|bhd|omr|jod|egp|ngn|kes|ghs|tnd|dzd|pkr|bdt|lkr|npr|mmk|khr|vnd|idr|myr|thb|twd|ars|clp|uyu|pyg|dop|gtq|hnl|nio|crc|pab|jmd|ttd|bbd|bsd|bzd|xcd|awg|ang|srd|gyd|uah|byn|kzt|uzs|azn|mdl|rsd|mkd|isk|hrk|afn|aoa|bif|bmd|bnd|btn|bwp|cdf|cve|djf|ern|etb|fjd|fkp|gip|gmd|gnf|htg|iqd|irr|kgs|kmf|kpw|kyd|lak|lbp|lrd|lsl|lyd|mga|mnt|mru|mur|mvr|mwk|mzn|pgk|rwf|sbd|scr|sdg|shp|sle|ssp|stn|svc|syp|szl|tjs|tmt|tzs|ugx|ves|vuv|wst|xaf|xof|xpf|zmw|zwl)`;
const CURRENCY_SYMBOLS = String.raw`[$€£¥₹₩₺₽฿₴₸₦₫₱₼₾₪₡₭₮₵₲₨৳៛]`;
const CURRENCY_AMOUNT = new RegExp(
  String.raw`${CURRENCY_SYMBOLS}\s*[~≈]?\s*(?:\d|\.\d)` +
    String.raw`|\d[\d,.]*\s*[kmb]?\+?(?:(?:\s*-\s*|\s+)(?:thousand|million|billion|trillion))?(?:\s*-\s*|\s*)(?:(?:${CURRENCY_CODES}|dollars?|bucks|euros?|pounds?|yen)\b|(?:us|hk|nz|ca|au|sg|mx|br|tw|nt|jm|tt|bb|bs|bz|gy|sr|fj|sb|lr|ec|ar|cl|co|uy|py|do|a|s|r|c)\$(?![a-z0-9]))` +
    String.raw`|(?<!\b(?:version|range)\s*[:#-]?\s*(?:\d+(?:\.\d+)*\s*[-–—]\s*)?)(?<!\b(?:version|range)\s*[:#-]?\s*\d+(?:\.\d+)*(?:\s*[-–—]\s*\d+(?:\.\d+)*)?\.)(?<!\d)(?:${AMOUNT}|\d+)(?:(?:\s*-\s*|\s+)(?:thousand|million|billion|trillion))?\s*${CURRENCY_SYMBOLS}` +
    String.raw`|\b${CURRENCY_CODES}(?![a-z])\s*\(\s*(?:${PAREN_AMOUNT})|\b${CURRENCY_CODES}(?![a-z])(?:\s*[-:=]\s*[~≈]?\s*|\s*\$?\s*[~≈]?\s*)(?:${MARKED_AMOUNT}|(?<=\b(?:pay|pays|paid|paying|earn|earns|earned|earning|receive|receives|received|get|gets|win|wins|share|shares|reward|rewards|payout|bonus|prize|bounty|salary|grant|funding|funded|cost|costs|costing|price|priced|budget|fee|fees|charge|charges|spend|spends|spent|worth|total)\b[^.!?]{0,80})(?:\d+\.\d+|\d+)(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])|${RATE_AMOUNT}\+?(?=\s+(?:a|per)\s+\w)|${RATE_AMOUNT}\+?(?=\s+(?:monthly|weekly|daily)\b)|${RATE_AMOUNT}\+?(?=\s+(?:bounty|bounties|reward|rewards|prize|prizes|payout|payouts|bonus|bonuses)\b)|(?:\d+\.\d+|\d+)(?:\s*[-–—]\s*(?:\d+\.\d+|\d+))?(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])(?=\s*[.!?]*\s*$)|\d+(?:\s*[-–—]\s*\d+)?\+?(?!\d)(?![.,]\d)(?!\s*\/\s*\d)(?![a-z0-9])(?!\s+(?:roadmap|ways|steps|compatibility|version|mm|millimetres?|millimeters?|cm|centimetres?|centimeters?)\b)(?!\s*[-–—]\s*\d+\+?\s+(?:roadmap|ways|steps)\b)(?!\+\s+(?:roadmap|ways|steps)\b))` +
    String.raw`|\b(?:dollars?|bucks|euros?|pounds?|yen)\s*\(\s*(?:${PAREN_AMOUNT})|\b(?:dollars?|bucks|euros?|pounds?|yen)(?:\s*[-:=]\s*|\s*\$?\s*)(?:${MARKED_AMOUNT}|(?<=\b(?:pay|pays|paid|paying|earn|earns|earned|earning|receive|receives|received|get|gets|win|wins|share|shares|reward|rewards|payout|bonus|prize|bounty|salary|grant|funding|funded|cost|costs|costing|price|priced|budget|fee|fees|charge|charges|spend|spends|spent|worth|total)\b[^.!?]{0,80})(?:\d+\.\d+|\d+)(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])|${RATE_AMOUNT}\+?(?=\s+(?:a|per)\s+\w)|${RATE_AMOUNT}\+?(?=\s+(?:monthly|weekly|daily)\b)|${RATE_AMOUNT}\+?(?=\s+(?:bounty|bounties|reward|rewards|prize|prizes|payout|payouts|bonus|bonuses)\b)|(?:\d+\.\d+|\d+)(?:\s*[-–—]\s*(?:\d+\.\d+|\d+))?(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])(?=\s*[.!?]*\s*$)|\d+(?:\s*[-–—]\s*\d+)?\+?(?!\d)(?![.,]\d)(?!\s*\/\s*\d)(?![a-z0-9])(?!\s+(?:roadmap|ways|steps|compatibility|version|mm|millimetres?|millimeters?|cm|centimetres?|centimeters?)\b)(?!\s*[-–—]\s*\d+\+?\s+(?:roadmap|ways|steps)\b)(?!\+\s+(?:roadmap|ways|steps)\b))`,
  "iu",
);

const HOMOGRAPH_CODES = String.raw`(?:ALL|TOP|TRY|PEN|CUP|MAD|MOP|BOB|GEL|CAD|RON|COP|RUB|BAM|NAD|SOS|YER)`;
const HOMOGRAPH_AMOUNT = new RegExp(
  String.raw`\b${HOMOGRAPH_CODES}(?![A-Za-z])(?:\s*[-:=]\s*[~≈]?\s*|\s*\$?\s*[~≈]?\s*)(?:${MARKED_AMOUNT})(?!\s+(?i:members?|reasons?|users?|people|persons?|participants?|contributors?|developers?|builders?|agents?|teams?|projects?|tasks?|items?|entries|posts?|comments?|followers?|subscribers?|customers?|clients?|students?|players?|wins?|designs?|sketches|coats?|times?|skills?|seasons?)\b)` +
    String.raw`|(?:${MARKED_AMOUNT})\+?(?:\s*-\s*|\s*)${HOMOGRAPH_CODES}\b` +
    String.raw`|\b${HOMOGRAPH_CODES}\s*\(\s*(?:${PAREN_AMOUNT})`,
  "u",
);

const HOMOGRAPH_CONTEXT_AMOUNT = new RegExp(
  String.raw`(?<=\b(?:pay|pays|paid|paying|earn|earns|earned|earning|receive|receives|received|get|gets|win|wins|share|shares|reward|rewards|payout|bonus|prize|bounty|salary|grant|funding|funded|cost|costs|costing|price|priced|budget|fee|fees|charge|charges|spend|spends|spent|worth|total)\b[^.!?]{0,80})\d[\d,.]*\s*[kmb]?\+?(?:\s*-\s*|\s*)${HOMOGRAPH_CODES}\b` +
    String.raw`|\b${HOMOGRAPH_CODES}(?![a-z])(?:\s*[-:=]\s*[~≈]?\s*|\s*\$?\s*[~≈]?\s*)(?:(?<=\b(?:pay|pays|paid|paying|earn|earns|earned|earning|receive|receives|received|get|gets|win|wins|share|shares|reward|rewards|payout|bonus|prize|bounty|salary|grant|funding|funded|cost|costs|costing|price|priced|budget|fee|fees|charge|charges|spend|spends|spent|worth|total)\b[^.!?]{0,80})(?:${MARKED_AMOUNT}|(?:\d+\.\d+|\d+)(?!\d)(?!\s*\/\s*\d)(?![a-z0-9]))|(?:${MARKED_AMOUNT})(?=\s+(?:(?:a|per)\s+\w+|monthly|weekly|daily|bounty|bounties|reward|rewards|prize|prizes|payout|payouts|bonus|bonuses)\b)|${RATE_AMOUNT}\+?(?=\s+(?:a|per)\s+\w)|${RATE_AMOUNT}\+?(?=\s+(?:monthly|weekly|daily)\b)|${RATE_AMOUNT}\+?(?=\s+(?:bounty|bounties|reward|rewards|prize|prizes|payout|payouts|bonus|bonuses)\b)|(?:\d+\.\d+|\d+)(?:\s*[-–—]\s*(?:\d+\.\d+|\d+))?(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])(?=\s*[.!?]*\s*$))` +
    String.raw`|${RATE_AMOUNT}\+?(?:\s*-\s*|\s*)${HOMOGRAPH_CODES}\b(?=\s+(?:(?:a|per)\s+\w+|monthly|weekly|daily|bounty|bounties|reward|rewards|prize|prizes|payout|payouts|bonus|bonuses)\b)`,
  "iu",
);

const TECH_CODES = String.raw`(?:php|amd)`;
const TECH_CURRENCY_AMOUNT = new RegExp(
  String.raw`\d[\d,.]*\s*[kmb]?\+?(?:\s*-\s*|\s*)${TECH_CODES}\b(?!\s+(?:chips?|series|support|version|compatibility|daily)\b)` +
    String.raw`|\b${TECH_CODES}(?![a-z])\s*\(\s*(?:${PAREN_AMOUNT})` +
    String.raw`|\b${TECH_CODES}(?![a-z])(?:\s*[-:=]\s*[~≈]?\s*|\s*\$?\s*[~≈]?\s*)(?:(?<=\b(?:pay|pays|paid|paying|earn|earns|earned|earning|receive|receives|received|get|gets|win|wins|share|shares|reward|rewards|payout|bonus|prize|bounty|salary|grant|funding|funded|cost|costs|costing|price|priced|budget|fee|fees|charge|charges|spend|spends|spent|worth|total)\b[^.!?]{0,80})(?:\d+\.\d+|\d+)(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])|${RATE_AMOUNT}\+?(?=\s+(?:a|per)\s+\w)|${RATE_AMOUNT}\+?(?=\s+(?:monthly|weekly)\b)|${RATE_AMOUNT}\+?(?=\s+(?:bounty|bounties|reward|rewards|prize|prizes|payout|payouts|bonus|bonuses)\b)|(?:\d{2,}\.\d+|\d+)(?:\s*[-–—]\s*(?:\d+\.\d+|\d+))?(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])(?=\s*[.!?]*\s*$))` +
    String.raw`|\bphp(?![a-z])(?:\s*[-:=]\s*[~≈]?\s*|\s*\$?\s*[~≈]?\s*)(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?[kmb]|\d{3,})(?!\d)(?![a-z0-9])(?!\s+(?:support|version|compatibility|series|errors?|status(?:es)?|responses?|requests?|warnings?|notices?|exceptions?|failures?|bugs?|issues?)\b)`,
  "iu",
);

/** @throws {never} */
function statesAmount(sentence: string, symbol: string | undefined): boolean {
  if (CURRENCY_AMOUNT.test(sentence) || HOMOGRAPH_AMOUNT.test(sentence) || HOMOGRAPH_CONTEXT_AMOUNT.test(sentence) || TECH_CURRENCY_AMOUNT.test(sentence)) return true;
  if (symbol === undefined || !/^[a-z0-9]+$/iu.test(symbol)) return false;
  return new RegExp(
    String.raw`\d[\d,.]*\s*[kmb]?\+?(?:(?:\s*-\s*|\s+)(?:thousand|million|billion|trillion))?(?:\s*-\s*|\s*)\$?${symbol}\b|(?<=\b(?:pay|pays|paid|paying|earn|earns|earned|earning|receive|receives|received|get|gets|win|wins|share|shares|reward|rewards|payout|bonus|prize|bounty|salary|grant|funding|funded|cost|costs|costing|price|priced|budget|fee|fees|charge|charges|spend|spends|spent|worth|total)\b[^.!?]{0,80})(?<![\w$])\$?${symbol}(?:${AMOUNT}|\d+)(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])|(?<![\w$])\$?${symbol}(?:${AMOUNT}|\d+)(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])\+?(?=\s+(?:(?:a|per)\s+\w|monthly|weekly|daily|bounty|bounties|reward|rewards|prize|prizes|payout|payouts|bonus|bonuses)\b)|(?<![\w$])\$?${symbol}\s*\(\s*(?:${PAREN_AMOUNT})|(?<![\w$])\$?${symbol}(?:\s+|\s*[-:=]\s*)(?:${MARKED_AMOUNT}|(?<=\b(?:pay|pays|paid|paying|earn|earns|earned|earning|receive|receives|received|get|gets|win|wins|share|shares|reward|rewards|payout|bonus|prize|bounty|salary|grant|funding|funded|cost|costs|costing|price|priced|budget|fee|fees|charge|charges|spend|spends|spent|worth|total)\b[^.!?]{0,80})(?:\d+\.\d+|\d+)(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])|${RATE_AMOUNT}\+?(?=\s+(?:a|per)\s+\w)|${RATE_AMOUNT}\+?(?=\s+(?:monthly|weekly|daily)\b)|${RATE_AMOUNT}\+?(?=\s+(?:bounty|bounties|reward|rewards|prize|prizes|payout|payouts|bonus|bonuses)\b)|(?:\d+\.\d+|\d+)(?:\s*[-–—]\s*(?:\d+\.\d+|\d+))?(?!\d)(?!\s*\/\s*\d)(?![a-z0-9])(?=\s*[.!?]*\s*$)|\d+(?:\s*[-–—]\s*\d+)?\+?(?!\d)(?![.,]\d)(?!\s*\/\s*\d)(?![a-z0-9])(?!\s+(?:roadmap|ways|steps|compatibility|version|mm|millimetres?|millimeters?|cm|centimetres?|centimeters?)\b)(?!\s*[-–—]\s*\d+\+?\s+(?:roadmap|ways|steps)\b)(?!\+\s+(?:roadmap|ways|steps)\b))(?![a-z0-9])`,
    "iu",
  ).test(sentence);
}

/** @throws {never} */
export function withoutAmounts(text: string, symbol: string | undefined): string {
  const sentences = text.replace(/([.!?])\s+/gu, "$1\n").split(/\n+/u);
  const kept = sentences.filter((sentence) => !statesAmount(sentence, symbol));
  return kept.length === sentences.length ? text : kept.join(" ");
}
