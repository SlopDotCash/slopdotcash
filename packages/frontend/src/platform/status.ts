//@ backend dafny
// spec/frontend/requests.md, "Loading, empty, stale, denied, invalid and unavailable remain distinct"

export function transientHttpStatus(status: number): boolean {
  //@ ensures \result === (Number.isInteger(status) && (status === 0 || (500 <= status && status <= 599)))
  //@ ensures status >= 400 && status < 500 ==> !\result
  return Number.isInteger(status) && (status === 0 || (status >= 500 && status <= 599));
}
