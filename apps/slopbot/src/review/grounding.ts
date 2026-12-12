//@ backend dafny
// spec/slopbot/closure.md, "Grounding and the duplicate relation are checked by the service, never taken from the model"

export const minimumQuoteChars = 8;

export interface RuleRef { source: string; quote: string }
export interface PolicyText { path: string; text: string }

/** @throws {never} */
//@ pure
export function isInvisibleCode(code: number): boolean {
  return code < 32 || (code >= 127 && code <= 159) || code === 173 || code === 847 || code === 1564
    || (code >= 4447 && code <= 4448) || (code >= 6068 && code <= 6069) || (code >= 6155 && code <= 6159)
    || (code >= 8203 && code <= 8207) || (code >= 8234 && code <= 8238) || (code >= 8288 && code <= 8303)
    || code === 10240 || code === 12644 || (code >= 57344 && code <= 63743)
    || (code >= 65024 && code <= 65039) || code === 65279 || code === 65440 || (code >= 65520 && code <= 65528);
}

/** @throws {never} */
//@ pure
export function isInvisiblePair(high: number, low: number): boolean {
  return (high >= 56128 && high <= 56131 && low >= 56320 && low <= 57343)
    || (high === 55343 && low >= 56480 && low <= 56483)
    || (high === 55348 && low >= 56691 && low <= 56698);
}

/** @throws {never} */
export function visibleQuote(quote: string): string {
  let out = "";
  let i = 0;
  while (i < quote.length) {
    //@ invariant 0 <= i && i <= quote.length
    //@ decreases quote.length - i
    if (i + 1 < quote.length && isInvisiblePair(quote.charCodeAt(i), quote.charCodeAt(i + 1))) {
      i = i + 2;
    } else {
      if (!isInvisibleCode(quote.charCodeAt(i))) out = out + quote.slice(i, i + 1);
      i = i + 1;
    }
  }
  return out;
}

/** @throws {never} */
//@ pure
export function substantive(quote: string): boolean {
  return visibleQuote(quote).trim().length >= minimumQuoteChars;
}

/** @throws {never} */
//@ pure
export function evidenceFound(evidence: string[], itemText: string): boolean {
  //@ ensures \result ==> evidence.length > 0
  //@ ensures \result ==> forall(k, 0 <= k && k < evidence.length ==> itemText.includes(evidence[k]))
  return evidence.some((quote) => substantive(quote)) && evidence.every((quote) => itemText.includes(quote));
}

/** @throws {never} */
//@ pure
export function ruleQuoted(rule: RuleRef, policy: PolicyText[]): boolean {
  return substantive(rule.quote) && policy.some((file) => file.path === rule.source && file.text.includes(rule.quote));
}

/** @throws {never} */
//@ pure
export function rulesFound(rules: RuleRef[], policy: PolicyText[]): boolean {
  //@ ensures \result ==> rules.length > 0
  //@ ensures \result ==> forall(k, 0 <= k && k < rules.length ==> ruleQuoted(rules[k], policy))
  return rules.length > 0 && rules.every((rule) => ruleQuoted(rule, policy));
}
