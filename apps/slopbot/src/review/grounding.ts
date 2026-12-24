//@ backend dafny
// spec/slopbot/closure.md, "Grounding and the duplicate relation are checked by the service, never taken from the model"

export const minimumQuoteChars = 8;

export interface RuleRef { source: string; quote: string }
export interface PolicyText { path: string; text: string }

/** @throws {never} */
//@ pure
export function substantive(quote: string): boolean {
  return quote.trim().length >= minimumQuoteChars;
}

/** @throws {never} */
//@ pure
export function evidenceFound(evidence: string[], itemText: string): boolean {
  //@ ensures \result ==> evidence.length > 0
  //@ ensures \result ==> forall(k, 0 <= k && k < evidence.length ==> itemText.includes(evidence[k].trim()))
  const quotes = evidence.map((quote) => quote.trim());
  return quotes.some((quote) => substantive(quote)) && quotes.every((quote) => itemText.includes(quote));
}

/** @throws {never} */
//@ pure
export function ruleQuoted(rule: RuleRef, policy: PolicyText[]): boolean {
  const quote = rule.quote.trim();
  return substantive(quote) && policy.some((file) => file.path === rule.source && file.text.includes(quote));
}

/** @throws {never} */
//@ pure
export function rulesFound(rules: RuleRef[], policy: PolicyText[]): boolean {
  //@ ensures \result ==> rules.length > 0
  //@ ensures \result ==> forall(k, 0 <= k && k < rules.length ==> ruleQuoted(rules[k], policy))
  return rules.length > 0 && rules.every((rule) => ruleQuoted(rule, policy));
}
