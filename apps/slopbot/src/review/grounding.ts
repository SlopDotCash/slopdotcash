//@ backend dafny
// spec/slopbot/closure.md, "Grounding and the duplicate relation are checked by the service, never taken from the model"

export const minimumQuoteChars = 8;

export interface RuleRef { source: string; quote: string }
export interface PolicyText { path: string; text: string }

/** @throws {never} */
//@ pure
export function substantive(quote: string): boolean {
  let visible = 0;
  for (let i = 0; i < quote.length; i += 1) {
    const code = quote.charCodeAt(i);
    if (code >= 0xdc00 && code <= 0xdfff) continue;
    if (code <= 0x20 || (code >= 0x7f && code <= 0xa0) || code === 0xad || code === 0x1680 || (code >= 0x2000 && code <= 0x200f) || code === 0x2028 || code === 0x2029 || (code >= 0x202a && code <= 0x202e) || code === 0x202f || code === 0x205f || code === 0x2060 || (code >= 0x2066 && code <= 0x2069) || code === 0x3000 || code === 0xfeff) continue;
    visible += 1;
    if (visible >= minimumQuoteChars) return true;
  }
  return false;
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
